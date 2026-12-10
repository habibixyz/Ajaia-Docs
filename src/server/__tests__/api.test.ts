import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { DEMO_PASSWORD, seedInitialData } from '../db/seed';
import { SqliteStore } from '../db/store';

function makeTempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ajaia-docs-test-'));
  return path.join(dir, 'test.db');
}

describe('Ajaia Docs API & Persistence', () => {
  const storesToClose: SqliteStore[] = [];
  const dirsToRemove: string[] = [];

  afterEach(async () => {
    while (storesToClose.length > 0) {
      await storesToClose.pop()!.close();
    }
    while (dirsToRemove.length > 0) {
      const dir = dirsToRemove.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  async function setupTestApp() {
    const dbPath = makeTempDbPath();
    dirsToRemove.push(path.dirname(dbPath));
    const store = new SqliteStore(dbPath);
    storesToClose.push(store);
    await store.init();
    await seedInitialData(store);
    const app = createApp(store);
    return { app, store, dbPath };
  }

  it('requires authentication for document endpoints and supports login + registration', async () => {
    const { app } = await setupTestApp();

    const unauth = await request(app).get('/api/documents');
    expect(unauth.status).toBe(401);

    const agent = request.agent(app);
    const login = await agent
      .post('/api/auth/login')
      .send({ email: 'alex@ajaia.demo', password: DEMO_PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body.user.email).toBe('alex@ajaia.demo');

    const docs = await agent.get('/api/documents');
    expect(docs.status).toBe(200);
    expect(Array.isArray(docs.body.documents)).toBe(true);
    expect(docs.body.documents.length).toBeGreaterThanOrEqual(3);

    // Duplicate registration rejected
    const dup = await request(app).post('/api/auth/register').send({
      name: 'Alex Clone',
      email: 'alex@ajaia.demo',
      password: 'password123',
    });
    expect(dup.status).toBe(409);
  });

  it('creates, renames, sanitizes, and persists rich-text documents across store restarts', async () => {
    const { app, store, dbPath } = await setupTestApp();
    const alex = request.agent(app);
    await alex.post('/api/auth/demo-switch').send({ userId: 'user-alex' });

    const created = await alex.post('/api/documents').send({
      title: 'Initial Draft',
      contentHtml: '<p>Hello world</p>',
    });
    expect(created.status).toBe(201);
    const docId = created.body.document.id as string;

    // Update title + formatted HTML + malicious script tag that should be stripped
    const updated = await alex.patch(`/api/documents/${docId}`).send({
      title: 'Renamed Architecture Draft',
      contentHtml:
        '<h1>Overview</h1><p><strong>Bold</strong>, <em>italic</em>, <u>underline</u></p><ul><li>Item 1</li></ul><script>alert(1)</script>',
    });
    expect(updated.status).toBe(200);
    expect(updated.body.document.title).toBe('Renamed Architecture Draft');
    expect(updated.body.document.contentHtml).toContain('<h1>Overview</h1>');
    expect(updated.body.document.contentHtml).toContain('<u>underline</u>');
    expect(updated.body.document.contentHtml).not.toContain('<script>');

    // Simulate full server restart by closing store and opening a new SqliteStore on same file
    await store.close();
    storesToClose.pop();

    const reopenedStore = new SqliteStore(dbPath);
    storesToClose.push(reopenedStore);
    await reopenedStore.init();
    const reopenedApp = createApp(reopenedStore);

    const alexReopened = request.agent(reopenedApp);
    await alexReopened.post('/api/auth/demo-switch').send({ userId: 'user-alex' });
    const fetched = await alexReopened.get(`/api/documents/${docId}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.document.title).toBe('Renamed Architecture Draft');
    expect(fetched.body.document.contentHtml).toContain('<ul><li>Item 1</li></ul>');
  });

  it('enforces owner, editor, and viewer permissions on shared documents', async () => {
    const { app } = await setupTestApp();
    const alex = request.agent(app);
    const maya = request.agent(app);
    const sam = request.agent(app);

    await alex.post('/api/auth/demo-switch').send({ userId: 'user-alex' });
    await maya.post('/api/auth/demo-switch').send({ userId: 'user-maya' });
    await sam.post('/api/auth/demo-switch').send({ userId: 'user-sam' });

    const created = await alex.post('/api/documents').send({
      title: 'Private Spec',
      contentHtml: '<p>Confidential</p>',
    });
    const docId = created.body.document.id as string;

    // Non-shared users are blocked
    expect((await maya.get(`/api/documents/${docId}`)).status).toBe(403);

    // Owner shares with Maya (editor) and Sam (viewer)
    const shareMaya = await alex
      .post(`/api/documents/${docId}/shares`)
      .send({ email: 'maya@ajaia.demo', role: 'editor' });
    expect(shareMaya.status).toBe(200);

    const shareSam = await alex
      .post(`/api/documents/${docId}/shares`)
      .send({ email: 'sam@ajaia.demo', role: 'viewer' });
    expect(shareSam.status).toBe(200);

    // Maya can edit, cannot manage shares or delete
    const mayaEdit = await maya
      .patch(`/api/documents/${docId}`)
      .send({ contentHtml: '<p>Updated by Maya</p>' });
    expect(mayaEdit.status).toBe(200);
    expect(
      (await maya.post(`/api/documents/${docId}/shares`).send({ email: 'sam@ajaia.demo', role: 'editor' })).status
    ).toBe(403);
    expect((await maya.delete(`/api/documents/${docId}`)).status).toBe(403);

    // Sam can view, cannot edit or delete
    const samGet = await sam.get(`/api/documents/${docId}`);
    expect(samGet.status).toBe(200);
    expect(samGet.body.document.accessRole).toBe('viewer');
    expect(
      (await sam.patch(`/api/documents/${docId}`).send({ title: 'Hacked' })).status
    ).toBe(403);

    // Owner revokes Sam's access -> Sam is blocked again
    const revoke = await alex.delete(`/api/documents/${docId}/shares/user-sam`);
    expect(revoke.status).toBe(200);
    expect((await sam.get(`/api/documents/${docId}`)).status).toBe(403);
  });

  it('imports .md and .txt files and rejects unsupported or empty uploads with clear errors', async () => {
    const { app } = await setupTestApp();
    const alex = request.agent(app);
    await alex.post('/api/auth/demo-switch').send({ userId: 'user-alex' });

    // Markdown import -> new editable doc
    const mdRes = await alex
      .post('/api/documents/import')
      .attach('file', Buffer.from('# Release Plan\n\n- Ship MVP\n- **Verify** tests\n'), 'release_plan.md');
    expect(mdRes.status).toBe(201);
    expect(mdRes.body.document.title).toBe('release plan');
    expect(mdRes.body.document.sourceFileName).toBe('release_plan.md');
    expect(mdRes.body.document.contentHtml).toContain('<h1>Release Plan</h1>');
    expect(mdRes.body.document.contentHtml).toContain('<strong>Verify</strong>');

    // Text import -> new editable doc
    const txtRes = await alex
      .post('/api/documents/import')
      .attach('file', Buffer.from('First paragraph\n\nSecond paragraph'), 'meeting-notes.txt');
    expect(txtRes.status).toBe(201);
    expect(txtRes.body.document.contentHtml).toContain('<p>First paragraph</p><p>Second paragraph</p>');

    // Import into existing draft
    const docId = txtRes.body.document.id as string;
    const appendRes = await alex
      .post(`/api/documents/${docId}/import`)
      .field('mode', 'append')
      .attach('file', Buffer.from('## Appendix\n\nExtra context'), 'appendix.md');
    expect(appendRes.status).toBe(200);
    expect(appendRes.body.document.contentHtml).toContain('First paragraph');
    expect(appendRes.body.document.contentHtml).toContain('<h2>Appendix</h2>');

    // Unsupported extension rejected
    const badExt = await alex
      .post('/api/documents/import')
      .attach('file', Buffer.from('%PDF-1.4'), 'spec.pdf');
    expect(badExt.status).toBe(400);
    expect(badExt.body.error).toContain('.txt, .md, and .docx');

    // Empty file rejected
    const emptyRes = await alex
      .post('/api/documents/import')
      .attach('file', Buffer.from(''), 'empty.txt');
    expect(emptyRes.status).toBe(400);

    // Corrupt .docx returns friendly 400 error
    const badDocx = await alex
      .post('/api/documents/import')
      .attach('file', Buffer.from('not-a-valid-zip-docx'), 'corrupt.docx');
    expect(badDocx.status).toBe(400);
    expect(badDocx.body.error).toContain('.docx');
  });

  it('exports documents as Markdown and blocks viewer draft imports', async () => {
    const { app } = await setupTestApp();
    const alex = request.agent(app);
    const sam = request.agent(app);
    await alex.post('/api/auth/demo-switch').send({ userId: 'user-alex' });
    await sam.post('/api/auth/demo-switch').send({ userId: 'user-sam' });

    const created = await alex.post('/api/documents').send({
      title: 'Export Test',
      contentHtml: '<h1>Heading</h1><p>Hello <strong>team</strong></p>',
    });
    const docId = created.body.document.id as string;
    await alex.post(`/api/documents/${docId}/shares`).send({ email: 'sam@ajaia.demo', role: 'viewer' });

    const exportRes = await sam.get(`/api/documents/${docId}/export`);
    expect(exportRes.status).toBe(200);
    expect(exportRes.text).toContain('# Export Test');
    expect(exportRes.text).toContain('**team**');

    const viewerImport = await sam
      .post(`/api/documents/${docId}/import`)
      .attach('file', Buffer.from('Should fail'), 'note.txt');
    expect(viewerImport.status).toBe(403);
  });
});
