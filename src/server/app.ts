import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { toPublicUser, type DocStore } from './db/store';
import {
  clearSessionCookie,
  hashPassword,
  requireAuth,
  setSessionCookie,
  verifyPassword,
  verifySessionToken,
  SESSION_COOKIE_NAME,
  type AuthenticatedRequest,
} from './services/auth';
import {
  FileImportError,
  MAX_UPLOAD_BYTES,
  parseUploadedFile,
} from './services/fileImport';
import { htmlToMarkdown } from './services/sanitize';

const AVATAR_PALETTE = ['#2563eb', '#7c3aed', '#059669', '#d97706', '#db2777', '#0891b2'];

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(100),
});

const createDocSchema = z.object({
  title: z.string().trim().max(200).optional(),
  contentHtml: z.string().max(1_000_000).optional(),
});

const updateDocSchema = z
  .object({
    title: z.string().trim().min(1, 'Title cannot be empty.').max(200).optional(),
    contentHtml: z.string().max(1_000_000).optional(),
  })
  .refine((data) => data.title !== undefined || data.contentHtml !== undefined, {
    message: 'Provide at least a title or contentHtml to update.',
  });

const shareSchema = z.object({
  email: z.string().trim().email('Please enter a valid collaborator email.'),
  role: z.enum(['viewer', 'editor']),
});

export function createApp(store: DocStore): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES },
  });

  const authMiddleware = requireAuth(async (id) => {
    const user = await store.findUserById(id);
    return user ? toPublicUser(user) : null;
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, driver: store.driver });
  });

  // Auth routes
  app.get('/api/auth/me', async (req, res, next) => {
    try {
      const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
      const session = verifySessionToken(token);
      const user = session ? await store.findUserById(session.userId) : null;
      const allUsers = await store.listUsers();
      const demoUsers = allUsers.filter((u) => u.email.endsWith('@ajaia.demo'));

      res.json({
        user: user ? toPublicUser(user) : null,
        demoUsers,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
        return;
      }

      const user = await store.findUserByEmail(parsed.data.email);
      if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      setSessionCookie(req, res, user.id);
      res.json({ user: toPublicUser(user) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/register', async (req, res, next) => {
    try {
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
        return;
      }

      const existing = await store.findUserByEmail(parsed.data.email);
      if (existing) {
        res.status(409).json({ error: 'An account with that email already exists.' });
        return;
      }

      const color = AVATAR_PALETTE[Math.floor(Math.random() * AVATAR_PALETTE.length)];
      const created = await store.createUser({
        email: parsed.data.email,
        name: parsed.data.name,
        passwordHash: hashPassword(parsed.data.password),
        avatarColor: color,
        roleLabel: 'Team Member',
        isDemo: false,
      });

      setSessionCookie(req, res, created.id);
      res.status(201).json({ user: toPublicUser(created) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/demo-switch', async (req, res, next) => {
    try {
      const userId = typeof req.body?.userId === 'string' ? req.body.userId : '';
      if (!userId) {
        res.status(400).json({ error: 'userId is required.' });
        return;
      }

      const user = await store.findUserById(userId);
      if (!user || !user.isDemo) {
        res.status(404).json({ error: 'Demo user not found.' });
        return;
      }

      setSessionCookie(req, res, user.id);
      res.json({ user: toPublicUser(user) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  // Workspace users directory (for share picker)
  app.get('/api/users', authMiddleware, async (_req, res, next) => {
    try {
      const users = await store.listUsers();
      res.json({ users });
    } catch (err) {
      next(err);
    }
  });

  // Documents CRUD
  app.get('/api/documents', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
    try {
      const documents = await store.listDocumentsForUser(req.currentUser!.id);
      res.json({ documents });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/documents', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = createDocSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid document input.' });
        return;
      }

      const document = await store.createDocument({
        ownerId: req.currentUser!.id,
        title: parsed.data.title || 'Untitled Document',
        contentHtml: parsed.data.contentHtml || '<p></p>',
      });
      res.status(201).json({ document });
    } catch (err) {
      next(err);
    }
  });

  // File upload -> create new editable document
  app.post(
    '/api/documents/import',
    authMiddleware,
    upload.single('file'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        if (!req.file) {
          throw new FileImportError(400, 'Please choose a .txt, .md, or .docx file to upload.');
        }

        const imported = await parseUploadedFile(req.file);
        const document = await store.createDocument({
          ownerId: req.currentUser!.id,
          title: imported.title,
          contentHtml: imported.contentHtml,
          sourceFileName: imported.sourceFileName,
        });

        res.status(201).json({ document, warnings: imported.warnings });
      } catch (err) {
        next(err);
      }
    }
  );

  // File upload -> import into existing draft
  app.post(
    '/api/documents/:id/import',
    authMiddleware,
    upload.single('file'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        if (!req.file) {
          throw new FileImportError(400, 'Please choose a .txt, .md, or .docx file to import.');
        }

        const existing = await store.getDocumentForUser(req.params.id, req.currentUser!.id);
        if (existing.status === 'not_found') {
          res.status(404).json({ error: 'Document not found.' });
          return;
        }
        if (existing.status === 'forbidden' || existing.doc.accessRole === 'viewer') {
          res.status(403).json({ error: 'You do not have edit permission for this document.' });
          return;
        }

        const imported = await parseUploadedFile(req.file);
        const mode = req.body?.mode === 'replace' ? 'replace' : 'append';
        const mergedHtml =
          mode === 'replace'
            ? imported.contentHtml
            : `${existing.doc.contentHtml}<hr><p><em>Imported from ${imported.sourceFileName}:</em></p>${imported.contentHtml}`;

        const updated = await store.updateDocument(req.params.id, req.currentUser!.id, {
          contentHtml: mergedHtml,
        });

        if (updated.status !== 'ok') {
          res.status(403).json({ error: 'Unable to update document.' });
          return;
        }

        res.json({ document: updated.doc, warnings: imported.warnings });
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/documents/:id', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await store.getDocumentForUser(req.params.id, req.currentUser!.id);
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      if (result.status === 'forbidden') {
        res.status(403).json({ error: 'You do not have access to this document.' });
        return;
      }

      res.json({ document: result.doc });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/documents/:id/export', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await store.getDocumentForUser(req.params.id, req.currentUser!.id);
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      if (result.status === 'forbidden') {
        res.status(403).json({ error: 'You do not have access to this document.' });
        return;
      }

      const md = htmlToMarkdown(result.doc.title, result.doc.contentHtml);
      const safeName =
        result.doc.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'document';

      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}.md"`);
      res.send(md);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/documents/:id', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = updateDocSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload.' });
        return;
      }

      const result = await store.updateDocument(req.params.id, req.currentUser!.id, parsed.data);
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      if (result.status === 'forbidden') {
        res.status(403).json({ error: 'You have read-only access to this document.' });
        return;
      }

      res.json({ document: result.doc });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/documents/:id', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
    try {
      const status = await store.deleteDocument(req.params.id, req.currentUser!.id);
      if (status === 'not_found') {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      if (status === 'forbidden') {
        res.status(403).json({ error: 'Only the document owner can delete this document.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Sharing routes
  app.post(
    '/api/documents/:id/shares',
    authMiddleware,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = shareSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid share request.' });
          return;
        }

        const result = await store.upsertShare(
          req.params.id,
          req.currentUser!.id,
          parsed.data.email,
          parsed.data.role
        );

        if (result.status === 'not_found') {
          res.status(404).json({ error: 'Document not found.' });
          return;
        }
        if (result.status === 'forbidden') {
          res.status(403).json({ error: 'Only the document owner can manage sharing.' });
          return;
        }
        if (result.status === 'target_not_found') {
          res.status(404).json({
            error: `No workspace user found with email "${parsed.data.email}".`,
          });
          return;
        }
        if (result.status === 'cannot_share_with_self') {
          res.status(400).json({ error: 'You are already the owner of this document.' });
          return;
        }
        if (result.status !== 'ok') {
          res.status(400).json({ error: 'Unable to update sharing.' });
          return;
        }

        res.json({ shares: result.shares });
      } catch (err) {
        next(err);
      }
    }
  );

  app.delete(
    '/api/documents/:id/shares/:userId',
    authMiddleware,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const result = await store.removeShare(
          req.params.id,
          req.currentUser!.id,
          req.params.userId
        );

        if (result.status === 'not_found') {
          res.status(404).json({ error: 'Document not found.' });
          return;
        }
        if (result.status === 'forbidden') {
          res.status(403).json({ error: 'Only the document owner can revoke access.' });
          return;
        }
        if (result.status !== 'ok') {
          res.status(400).json({ error: 'Unable to revoke access.' });
          return;
        }

        res.json({ shares: result.shares });
      } catch (err) {
        next(err);
      }
    }
  );

  // Serve compiled frontend in production (or when dist/client exists)
  const clientDistDir = path.resolve(process.cwd(), 'dist', 'client');
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  // Centralized error handling
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof FileImportError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'File exceeds the 5 MB upload limit.' });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }

    console.error('[server error]', err);
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return app;
}
