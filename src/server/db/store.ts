import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { Pool } from 'pg';
import type {
  DocumentAccessRole,
  DocumentDetail,
  DocumentShare,
  DocumentSummary,
  ShareRole,
  UserPublic,
} from '../../shared/types';
import { extractPlainTextExcerpt, sanitizeDocumentHtml } from '../services/sanitize';

export interface UserRow extends UserPublic {
  passwordHash: string;
  isDemo: boolean;
  createdAt: string;
}

export type DocumentFetchResult =
  | { status: 'ok'; doc: DocumentDetail }
  | { status: 'not_found' }
  | { status: 'forbidden' };

export type DocumentUpdateResult =
  | { status: 'ok'; doc: DocumentDetail }
  | { status: 'not_found' }
  | { status: 'forbidden' };

export type ShareMutationResult =
  | { status: 'ok'; shares: DocumentShare[] }
  | { status: 'not_found' | 'forbidden' | 'target_not_found' | 'cannot_share_with_self' };

export interface DocStore {
  readonly driver: 'sqlite' | 'postgres';
  init(): Promise<void>;
  close(): Promise<void>;

  countUsers(): Promise<number>;
  listUsers(): Promise<UserPublic[]>;
  findUserById(id: string): Promise<UserRow | null>;
  findUserByEmail(email: string): Promise<UserRow | null>;
  createUser(input: {
    id?: string;
    email: string;
    name: string;
    passwordHash: string;
    avatarColor: string;
    roleLabel?: string;
    isDemo?: boolean;
  }): Promise<UserRow>;

  listDocumentsForUser(userId: string): Promise<DocumentSummary[]>;
  getDocumentForUser(docId: string, userId: string): Promise<DocumentFetchResult>;
  createDocument(input: {
    id?: string;
    ownerId: string;
    title: string;
    contentHtml: string;
    sourceFileName?: string | null;
  }): Promise<DocumentDetail>;
  updateDocument(
    docId: string,
    userId: string,
    patch: { title?: string; contentHtml?: string }
  ): Promise<DocumentUpdateResult>;
  deleteDocument(docId: string, userId: string): Promise<'ok' | 'not_found' | 'forbidden'>;

  upsertShare(
    docId: string,
    actorUserId: string,
    targetEmail: string,
    role: ShareRole
  ): Promise<ShareMutationResult>;
  removeShare(
    docId: string,
    actorUserId: string,
    targetUserId: string
  ): Promise<{ status: 'ok'; shares: DocumentShare[] } | { status: 'not_found' | 'forbidden' }>;
}

function toPublicUser(row: UserRow): UserPublic {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatarColor: row.avatarColor,
    roleLabel: row.roleLabel,
  };
}

export class SqliteStore implements DocStore {
  readonly driver = 'sqlite' as const;
  private db: Database.Database;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new Database(dbPath);
    this.db.pragma('foreign_keys = ON');
    if (dbPath !== ':memory:') {
      this.db.pragma('journal_mode = WAL');
    }
  }

  async init(): Promise<void> {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        avatar_color TEXT NOT NULL,
        role_label TEXT NOT NULL DEFAULT 'Member',
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        content_html TEXT NOT NULL,
        source_file_name TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS document_shares (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK(role IN ('viewer', 'editor')),
        created_at TEXT NOT NULL,
        UNIQUE(document_id, user_id)
      );

      CREATE INDEX IF NOT EXISTS idx_documents_owner ON documents(owner_id);
      CREATE INDEX IF NOT EXISTS idx_shares_doc ON document_shares(document_id);
      CREATE INDEX IF NOT EXISTS idx_shares_user ON document_shares(user_id);
    `);
  }

  async close(): Promise<void> {
    this.db.close();
  }

  async countUsers(): Promise<number> {
    const row = this.db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
    return row.count;
  }

  async listUsers(): Promise<UserPublic[]> {
    const rows = this.db
      .prepare('SELECT id, email, name, avatar_color, role_label FROM users ORDER BY is_demo DESC, name ASC')
      .all() as Array<{
      id: string;
      email: string;
      name: string;
      avatar_color: string;
      role_label: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      email: r.email,
      name: r.name,
      avatarColor: r.avatar_color,
      roleLabel: r.role_label,
    }));
  }

  private mapUserRow(r: {
    id: string;
    email: string;
    name: string;
    password_hash: string;
    avatar_color: string;
    role_label: string;
    is_demo: number;
    created_at: string;
  }): UserRow {
    return {
      id: r.id,
      email: r.email,
      name: r.name,
      passwordHash: r.password_hash,
      avatarColor: r.avatar_color,
      roleLabel: r.role_label,
      isDemo: r.is_demo === 1,
      createdAt: r.created_at,
    };
  }

  async findUserById(id: string): Promise<UserRow | null> {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as
      | Parameters<SqliteStore['mapUserRow']>[0]
      | undefined;
    return row ? this.mapUserRow(row) : null;
  }

  async findUserByEmail(email: string): Promise<UserRow | null> {
    const row = this.db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(email.trim()) as
      | Parameters<SqliteStore['mapUserRow']>[0]
      | undefined;
    return row ? this.mapUserRow(row) : null;
  }

  async createUser(input: {
    id?: string;
    email: string;
    name: string;
    passwordHash: string;
    avatarColor: string;
    roleLabel?: string;
    isDemo?: boolean;
  }): Promise<UserRow> {
    const id = input.id || crypto.randomUUID();
    const now = new Date().toISOString();
    const email = input.email.trim().toLowerCase();
    const roleLabel = input.roleLabel || 'Member';
    const isDemo = input.isDemo ? 1 : 0;

    this.db
      .prepare(
        `INSERT INTO users (id, email, name, password_hash, avatar_color, role_label, is_demo, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, email, input.name.trim(), input.passwordHash, input.avatarColor, roleLabel, isDemo, now);

    return {
      id,
      email,
      name: input.name.trim(),
      passwordHash: input.passwordHash,
      avatarColor: input.avatarColor,
      roleLabel,
      isDemo: Boolean(input.isDemo),
      createdAt: now,
    };
  }

  private getSharesForDocument(docId: string): DocumentShare[] {
    const rows = this.db
      .prepare(
        `SELECT s.id, s.document_id, s.user_id, s.role, s.created_at,
                u.name AS user_name, u.email AS user_email, u.avatar_color
         FROM document_shares s
         JOIN users u ON u.id = s.user_id
         WHERE s.document_id = ?
         ORDER BY s.created_at ASC`
      )
      .all(docId) as Array<{
      id: string;
      document_id: string;
      user_id: string;
      role: ShareRole;
      created_at: string;
      user_name: string;
      user_email: string;
      avatar_color: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      documentId: r.document_id,
      userId: r.user_id,
      userName: r.user_name,
      userEmail: r.user_email,
      avatarColor: r.avatar_color,
      role: r.role,
      createdAt: r.created_at,
    }));
  }

  async listDocumentsForUser(userId: string): Promise<DocumentSummary[]> {
    const rows = this.db
      .prepare(
        `SELECT d.id, d.title, d.content_html, d.owner_id, d.source_file_name, d.created_at, d.updated_at,
                u.name AS owner_name, u.email AS owner_email, u.avatar_color AS owner_avatar_color,
                CASE WHEN d.owner_id = ? THEN 'owner' ELSE s.role END AS access_role,
                (SELECT COUNT(*) FROM document_shares ds WHERE ds.document_id = d.id) AS share_count
         FROM documents d
         JOIN users u ON u.id = d.owner_id
         LEFT JOIN document_shares s ON s.document_id = d.id AND s.user_id = ?
         WHERE d.owner_id = ? OR s.user_id = ?
         ORDER BY d.updated_at DESC`
      )
      .all(userId, userId, userId, userId) as Array<{
      id: string;
      title: string;
      content_html: string;
      owner_id: string;
      source_file_name: string | null;
      created_at: string;
      updated_at: string;
      owner_name: string;
      owner_email: string;
      owner_avatar_color: string;
      access_role: DocumentAccessRole;
      share_count: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      excerpt: extractPlainTextExcerpt(r.content_html),
      ownerId: r.owner_id,
      ownerName: r.owner_name,
      ownerEmail: r.owner_email,
      ownerAvatarColor: r.owner_avatar_color,
      accessRole: r.access_role,
      shareCount: r.share_count,
      sourceFileName: r.source_file_name,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  async getDocumentForUser(docId: string, userId: string): Promise<DocumentFetchResult> {
    const row = this.db
      .prepare(
        `SELECT d.id, d.title, d.content_html, d.owner_id, d.source_file_name, d.created_at, d.updated_at,
                u.name AS owner_name, u.email AS owner_email, u.avatar_color AS owner_avatar_color,
                s.role AS shared_role
         FROM documents d
         JOIN users u ON u.id = d.owner_id
         LEFT JOIN document_shares s ON s.document_id = d.id AND s.user_id = ?
         WHERE d.id = ?`
      )
      .get(userId, docId) as
      | {
          id: string;
          title: string;
          content_html: string;
          owner_id: string;
          source_file_name: string | null;
          created_at: string;
          updated_at: string;
          owner_name: string;
          owner_email: string;
          owner_avatar_color: string;
          shared_role: ShareRole | null;
        }
      | undefined;

    if (!row) return { status: 'not_found' };

    const accessRole: DocumentAccessRole | null =
      row.owner_id === userId ? 'owner' : row.shared_role;

    if (!accessRole) return { status: 'forbidden' };

    const shares = this.getSharesForDocument(row.id);

    return {
      status: 'ok',
      doc: {
        id: row.id,
        title: row.title,
        excerpt: extractPlainTextExcerpt(row.content_html),
        contentHtml: row.content_html,
        ownerId: row.owner_id,
        ownerName: row.owner_name,
        ownerEmail: row.owner_email,
        ownerAvatarColor: row.owner_avatar_color,
        accessRole,
        shareCount: shares.length,
        sourceFileName: row.source_file_name,
        shares,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
    };
  }

  async createDocument(input: {
    id?: string;
    ownerId: string;
    title: string;
    contentHtml: string;
    sourceFileName?: string | null;
  }): Promise<DocumentDetail> {
    const id = input.id || crypto.randomUUID();
    const now = new Date().toISOString();
    const cleanTitle = input.title.trim() || 'Untitled Document';
    const cleanHtml = sanitizeDocumentHtml(input.contentHtml);

    this.db
      .prepare(
        `INSERT INTO documents (id, owner_id, title, content_html, source_file_name, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, input.ownerId, cleanTitle, cleanHtml, input.sourceFileName ?? null, now, now);

    const fetched = await this.getDocumentForUser(id, input.ownerId);
    if (fetched.status !== 'ok') {
      throw new Error('Failed to load newly created document');
    }
    return fetched.doc;
  }

  async updateDocument(
    docId: string,
    userId: string,
    patch: { title?: string; contentHtml?: string }
  ): Promise<DocumentUpdateResult> {
    const existing = await this.getDocumentForUser(docId, userId);
    if (existing.status !== 'ok') {
      return existing;
    }

    if (existing.doc.accessRole !== 'owner' && existing.doc.accessRole !== 'editor') {
      return { status: 'forbidden' };
    }

    const nextTitle = patch.title !== undefined ? patch.title.trim() || 'Untitled Document' : existing.doc.title;
    const nextHtml =
      patch.contentHtml !== undefined
        ? sanitizeDocumentHtml(patch.contentHtml)
        : existing.doc.contentHtml;
    const now = new Date().toISOString();

    this.db
      .prepare('UPDATE documents SET title = ?, content_html = ?, updated_at = ? WHERE id = ?')
      .run(nextTitle, nextHtml, now, docId);

    const updated = await this.getDocumentForUser(docId, userId);
    if (updated.status !== 'ok') {
      return { status: 'not_found' };
    }
    return updated;
  }

  async deleteDocument(docId: string, userId: string): Promise<'ok' | 'not_found' | 'forbidden'> {
    const row = this.db.prepare('SELECT owner_id FROM documents WHERE id = ?').get(docId) as
      | { owner_id: string }
      | undefined;

    if (!row) return 'not_found';
    if (row.owner_id !== userId) return 'forbidden';

    this.db.prepare('DELETE FROM documents WHERE id = ?').run(docId);
    return 'ok';
  }

  async upsertShare(
    docId: string,
    actorUserId: string,
    targetEmail: string,
    role: ShareRole
  ): Promise<ShareMutationResult> {
    const doc = this.db.prepare('SELECT owner_id FROM documents WHERE id = ?').get(docId) as
      | { owner_id: string }
      | undefined;
    if (!doc) return { status: 'not_found' };
    if (doc.owner_id !== actorUserId) return { status: 'forbidden' };

    const target = await this.findUserByEmail(targetEmail);
    if (!target) return { status: 'target_not_found' };
    if (target.id === doc.owner_id) return { status: 'cannot_share_with_self' };

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO document_shares (id, document_id, user_id, role, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(document_id, user_id) DO UPDATE SET role = excluded.role`
      )
      .run(id, docId, target.id, role, now);

    return { status: 'ok', shares: this.getSharesForDocument(docId) };
  }

  async removeShare(
    docId: string,
    actorUserId: string,
    targetUserId: string
  ): Promise<{ status: 'ok'; shares: DocumentShare[] } | { status: 'not_found' | 'forbidden' }> {
    const doc = this.db.prepare('SELECT owner_id FROM documents WHERE id = ?').get(docId) as
      | { owner_id: string }
      | undefined;
    if (!doc) return { status: 'not_found' };
    if (doc.owner_id !== actorUserId) return { status: 'forbidden' };

    this.db
      .prepare('DELETE FROM document_shares WHERE document_id = ? AND user_id = ?')
      .run(docId, targetUserId);

    return { status: 'ok', shares: this.getSharesForDocument(docId) };
  }
}

export class PostgresStore implements DocStore {
  readonly driver = 'postgres' as const;
  private pool: Pool;

  constructor(connectionString: string) {
    const useSsl =
      connectionString.includes('sslmode=require') ||
      connectionString.includes('neon.tech') ||
      connectionString.includes('supabase.co') ||
      connectionString.includes('render.com');

    this.pool = new Pool({
      connectionString,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    });
  }

  async init(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        avatar_color TEXT NOT NULL,
        role_label TEXT NOT NULL DEFAULT 'Member',
        is_demo BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        content_html TEXT NOT NULL,
        source_file_name TEXT,
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS document_shares (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK(role IN ('viewer', 'editor')),
        created_at TIMESTAMPTZ NOT NULL,
        UNIQUE(document_id, user_id)
      );

      CREATE INDEX IF NOT EXISTS idx_documents_owner ON documents(owner_id);
      CREATE INDEX IF NOT EXISTS idx_shares_doc ON document_shares(document_id);
      CREATE INDEX IF NOT EXISTS idx_shares_user ON document_shares(user_id);
    `);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async countUsers(): Promise<number> {
    const res = await this.pool.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM users');
    return Number(res.rows[0]?.count ?? 0);
  }

  async listUsers(): Promise<UserPublic[]> {
    const res = await this.pool.query<{
      id: string;
      email: string;
      name: string;
      avatar_color: string;
      role_label: string;
    }>('SELECT id, email, name, avatar_color, role_label FROM users ORDER BY is_demo DESC, name ASC');

    return res.rows.map((r) => ({
      id: r.id,
      email: r.email,
      name: r.name,
      avatarColor: r.avatar_color,
      roleLabel: r.role_label,
    }));
  }

  private mapUserRow(r: {
    id: string;
    email: string;
    name: string;
    password_hash: string;
    avatar_color: string;
    role_label: string;
    is_demo: boolean;
    created_at: Date | string;
  }): UserRow {
    return {
      id: r.id,
      email: r.email,
      name: r.name,
      passwordHash: r.password_hash,
      avatarColor: r.avatar_color,
      roleLabel: r.role_label,
      isDemo: Boolean(r.is_demo),
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async findUserById(id: string): Promise<UserRow | null> {
    const res = await this.pool.query('SELECT * FROM users WHERE id = $1', [id]);
    return res.rows[0] ? this.mapUserRow(res.rows[0]) : null;
  }

  async findUserByEmail(email: string): Promise<UserRow | null> {
    const res = await this.pool.query('SELECT * FROM users WHERE lower(email) = lower($1)', [
      email.trim(),
    ]);
    return res.rows[0] ? this.mapUserRow(res.rows[0]) : null;
  }

  async createUser(input: {
    id?: string;
    email: string;
    name: string;
    passwordHash: string;
    avatarColor: string;
    roleLabel?: string;
    isDemo?: boolean;
  }): Promise<UserRow> {
    const id = input.id || crypto.randomUUID();
    const now = new Date().toISOString();
    const email = input.email.trim().toLowerCase();
    const roleLabel = input.roleLabel || 'Member';
    const isDemo = Boolean(input.isDemo);

    await this.pool.query(
      `INSERT INTO users (id, email, name, password_hash, avatar_color, role_label, is_demo, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, email, input.name.trim(), input.passwordHash, input.avatarColor, roleLabel, isDemo, now]
    );

    return {
      id,
      email,
      name: input.name.trim(),
      passwordHash: input.passwordHash,
      avatarColor: input.avatarColor,
      roleLabel,
      isDemo,
      createdAt: now,
    };
  }

  private async getSharesForDocument(docId: string): Promise<DocumentShare[]> {
    const res = await this.pool.query<{
      id: string;
      document_id: string;
      user_id: string;
      role: ShareRole;
      created_at: Date | string;
      user_name: string;
      user_email: string;
      avatar_color: string;
    }>(
      `SELECT s.id, s.document_id, s.user_id, s.role, s.created_at,
              u.name AS user_name, u.email AS user_email, u.avatar_color
       FROM document_shares s
       JOIN users u ON u.id = s.user_id
       WHERE s.document_id = $1
       ORDER BY s.created_at ASC`,
      [docId]
    );

    return res.rows.map((r) => ({
      id: r.id,
      documentId: r.document_id,
      userId: r.user_id,
      userName: r.user_name,
      userEmail: r.user_email,
      avatarColor: r.avatar_color,
      role: r.role,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async listDocumentsForUser(userId: string): Promise<DocumentSummary[]> {
    const res = await this.pool.query<{
      id: string;
      title: string;
      content_html: string;
      owner_id: string;
      source_file_name: string | null;
      created_at: Date | string;
      updated_at: Date | string;
      owner_name: string;
      owner_email: string;
      owner_avatar_color: string;
      access_role: DocumentAccessRole;
      share_count: string;
    }>(
      `SELECT d.id, d.title, d.content_html, d.owner_id, d.source_file_name, d.created_at, d.updated_at,
              u.name AS owner_name, u.email AS owner_email, u.avatar_color AS owner_avatar_color,
              CASE WHEN d.owner_id = $1 THEN 'owner' ELSE s.role END AS access_role,
              (SELECT COUNT(*) FROM document_shares ds WHERE ds.document_id = d.id)::text AS share_count
       FROM documents d
       JOIN users u ON u.id = d.owner_id
       LEFT JOIN document_shares s ON s.document_id = d.id AND s.user_id = $1
       WHERE d.owner_id = $1 OR s.user_id = $1
       ORDER BY d.updated_at DESC`,
      [userId]
    );

    return res.rows.map((r) => ({
      id: r.id,
      title: r.title,
      excerpt: extractPlainTextExcerpt(r.content_html),
      ownerId: r.owner_id,
      ownerName: r.owner_name,
      ownerEmail: r.owner_email,
      ownerAvatarColor: r.owner_avatar_color,
      accessRole: r.access_role,
      shareCount: Number(r.share_count),
      sourceFileName: r.source_file_name,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    }));
  }

  async getDocumentForUser(docId: string, userId: string): Promise<DocumentFetchResult> {
    const res = await this.pool.query<{
      id: string;
      title: string;
      content_html: string;
      owner_id: string;
      source_file_name: string | null;
      created_at: Date | string;
      updated_at: Date | string;
      owner_name: string;
      owner_email: string;
      owner_avatar_color: string;
      shared_role: ShareRole | null;
    }>(
      `SELECT d.id, d.title, d.content_html, d.owner_id, d.source_file_name, d.created_at, d.updated_at,
              u.name AS owner_name, u.email AS owner_email, u.avatar_color AS owner_avatar_color,
              s.role AS shared_role
       FROM documents d
       JOIN users u ON u.id = d.owner_id
       LEFT JOIN document_shares s ON s.document_id = d.id AND s.user_id = $1
       WHERE d.id = $2`,
      [userId, docId]
    );

    const row = res.rows[0];
    if (!row) return { status: 'not_found' };

    const accessRole: DocumentAccessRole | null =
      row.owner_id === userId ? 'owner' : row.shared_role;
    if (!accessRole) return { status: 'forbidden' };

    const shares = await this.getSharesForDocument(row.id);

    return {
      status: 'ok',
      doc: {
        id: row.id,
        title: row.title,
        excerpt: extractPlainTextExcerpt(row.content_html),
        contentHtml: row.content_html,
        ownerId: row.owner_id,
        ownerName: row.owner_name,
        ownerEmail: row.owner_email,
        ownerAvatarColor: row.owner_avatar_color,
        accessRole,
        shareCount: shares.length,
        sourceFileName: row.source_file_name,
        shares,
        createdAt: new Date(row.created_at).toISOString(),
        updatedAt: new Date(row.updated_at).toISOString(),
      },
    };
  }

  async createDocument(input: {
    id?: string;
    ownerId: string;
    title: string;
    contentHtml: string;
    sourceFileName?: string | null;
  }): Promise<DocumentDetail> {
    const id = input.id || crypto.randomUUID();
    const now = new Date().toISOString();
    const cleanTitle = input.title.trim() || 'Untitled Document';
    const cleanHtml = sanitizeDocumentHtml(input.contentHtml);

    await this.pool.query(
      `INSERT INTO documents (id, owner_id, title, content_html, source_file_name, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, input.ownerId, cleanTitle, cleanHtml, input.sourceFileName ?? null, now, now]
    );

    const fetched = await this.getDocumentForUser(id, input.ownerId);
    if (fetched.status !== 'ok') {
      throw new Error('Failed to load newly created document');
    }
    return fetched.doc;
  }

  async updateDocument(
    docId: string,
    userId: string,
    patch: { title?: string; contentHtml?: string }
  ): Promise<DocumentUpdateResult> {
    const existing = await this.getDocumentForUser(docId, userId);
    if (existing.status !== 'ok') {
      return existing;
    }

    if (existing.doc.accessRole !== 'owner' && existing.doc.accessRole !== 'editor') {
      return { status: 'forbidden' };
    }

    const nextTitle = patch.title !== undefined ? patch.title.trim() || 'Untitled Document' : existing.doc.title;
    const nextHtml =
      patch.contentHtml !== undefined
        ? sanitizeDocumentHtml(patch.contentHtml)
        : existing.doc.contentHtml;
    const now = new Date().toISOString();

    await this.pool.query(
      'UPDATE documents SET title = $1, content_html = $2, updated_at = $3 WHERE id = $4',
      [nextTitle, nextHtml, now, docId]
    );

    const updated = await this.getDocumentForUser(docId, userId);
    if (updated.status !== 'ok') {
      return { status: 'not_found' };
    }
    return updated;
  }

  async deleteDocument(docId: string, userId: string): Promise<'ok' | 'not_found' | 'forbidden'> {
    const res = await this.pool.query<{ owner_id: string }>(
      'SELECT owner_id FROM documents WHERE id = $1',
      [docId]
    );
    const row = res.rows[0];
    if (!row) return 'not_found';
    if (row.owner_id !== userId) return 'forbidden';

    await this.pool.query('DELETE FROM documents WHERE id = $1', [docId]);
    return 'ok';
  }

  async upsertShare(
    docId: string,
    actorUserId: string,
    targetEmail: string,
    role: ShareRole
  ): Promise<ShareMutationResult> {
    const res = await this.pool.query<{ owner_id: string }>(
      'SELECT owner_id FROM documents WHERE id = $1',
      [docId]
    );
    const doc = res.rows[0];
    if (!doc) return { status: 'not_found' };
    if (doc.owner_id !== actorUserId) return { status: 'forbidden' };

    const target = await this.findUserByEmail(targetEmail);
    if (!target) return { status: 'target_not_found' };
    if (target.id === doc.owner_id) return { status: 'cannot_share_with_self' };

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    await this.pool.query(
      `INSERT INTO document_shares (id, document_id, user_id, role, created_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT(document_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
      [id, docId, target.id, role, now]
    );

    return { status: 'ok', shares: await this.getSharesForDocument(docId) };
  }

  async removeShare(
    docId: string,
    actorUserId: string,
    targetUserId: string
  ): Promise<{ status: 'ok'; shares: DocumentShare[] } | { status: 'not_found' | 'forbidden' }> {
    const res = await this.pool.query<{ owner_id: string }>(
      'SELECT owner_id FROM documents WHERE id = $1',
      [docId]
    );
    const doc = res.rows[0];
    if (!doc) return { status: 'not_found' };
    if (doc.owner_id !== actorUserId) return { status: 'forbidden' };

    await this.pool.query('DELETE FROM document_shares WHERE document_id = $1 AND user_id = $2', [
      docId,
      targetUserId,
    ]);

    return { status: 'ok', shares: await this.getSharesForDocument(docId) };
  }
}

export function createStore(): DocStore {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    return new PostgresStore(databaseUrl);
  }
  const sqlitePath = process.env.SQLITE_PATH?.trim() || path.resolve(process.cwd(), 'data', 'ajaia-docs.db');
  return new SqliteStore(sqlitePath);
}

export { toPublicUser };
