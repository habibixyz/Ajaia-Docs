import { hashPassword } from '../services/auth';
import type { DocStore } from './store';

export const DEMO_USERS = [
  {
    id: 'user-alex',
    email: 'alex@ajaia.demo',
    name: 'Alex Rivera',
    avatarColor: '#2563eb',
    roleLabel: 'Product Lead',
  },
  {
    id: 'user-maya',
    email: 'maya@ajaia.demo',
    name: 'Maya Chen',
    avatarColor: '#7c3aed',
    roleLabel: 'Staff Engineer',
  },
  {
    id: 'user-sam',
    email: 'sam@ajaia.demo',
    name: 'Sam Patel',
    avatarColor: '#059669',
    roleLabel: 'Product Designer',
  },
] as const;

export const DEMO_PASSWORD = 'demo-password';

export async function seedInitialData(store: DocStore): Promise<void> {
  const existingCount = await store.countUsers();
  if (existingCount > 0) return;

  const passwordHash = hashPassword(DEMO_PASSWORD);
  for (const user of DEMO_USERS) {
    await store.createUser({
      id: user.id,
      email: user.email,
      name: user.name,
      passwordHash,
      avatarColor: user.avatarColor,
      roleLabel: user.roleLabel,
      isDemo: true,
    });
  }

  const productBrief = await store.createDocument({
    id: 'doc-q3-product-brief',
    ownerId: 'user-alex',
    title: 'Q3 Internal Productivity Suite — Product Brief',
    contentHtml: `
      <h1>Q3 Internal Productivity Suite</h1>
      <p><strong>Goal:</strong> Help cross-functional teams draft, review, and share living specs without context switching.</p>
      <h2>Core Priorities</h2>
      <ul>
        <li><strong>Fast authoring:</strong> Clean rich-text formatting with reliable auto-save.</li>
        <li><strong>Frictionless import:</strong> Bring existing <em>.md</em>, <em>.txt</em>, and <em>.docx</em> drafts straight into editable docs.</li>
        <li><strong>Clear ownership:</strong> Simple <u>Owner / Editor / Viewer</u> boundaries so teams know who can edit.</li>
      </ul>
      <h2>Open Questions</h2>
      <ol>
        <li>Should version snapshots trigger manually or every 10 minutes?</li>
        <li>Which export formats do engineering and design teams rely on most?</li>
      </ol>
    `,
  });

  await store.upsertShare(productBrief.id, 'user-alex', 'maya@ajaia.demo', 'editor');
  await store.upsertShare(productBrief.id, 'user-alex', 'sam@ajaia.demo', 'viewer');

  await store.createDocument({
    id: 'doc-private-notes',
    ownerId: 'user-alex',
    title: '1:1 Agenda & Hiring Rubric (Private)',
    contentHtml: `
      <h2>Engineering Loop Calibration</h2>
      <p>Focus areas for upcoming Full Stack Product Engineer interviews:</p>
      <ul>
        <li>Product judgment under ambiguous scope</li>
        <li>End-to-end ownership across UI, API, and persistence</li>
        <li>Thoughtful, verifiable use of AI coding workflows</li>
      </ul>
    `,
  });

  const architectureSpec = await store.createDocument({
    id: 'doc-sync-architecture',
    ownerId: 'user-maya',
    title: 'Document Persistence & Sharing Architecture',
    contentHtml: `
      <h1>Persistence &amp; Access Control Spec</h1>
      <p>Written by Maya Chen and shared with the product team for review.</p>
      <h2>Storage Decisions</h2>
      <p>We store sanitized rich-text HTML alongside structured metadata in SQLite locally and PostgreSQL in cloud deployments.</p>
      <ul>
        <li><strong>Editor access:</strong> Can rename documents and update body content.</li>
        <li><strong>Viewer access:</strong> Read-only view; mutations rejected server-side with <code>403 Forbidden</code>.</li>
      </ul>
    `,
  });

  await store.upsertShare(architectureSpec.id, 'user-maya', 'alex@ajaia.demo', 'editor');
  await store.upsertShare(architectureSpec.id, 'user-maya', 'sam@ajaia.demo', 'viewer');

  const designSystem = await store.createDocument({
    id: 'doc-design-tokens',
    ownerId: 'user-sam',
    title: 'Editor Typography & Spacing Guidelines',
    contentHtml: `
      <h1>Typography &amp; Canvas Spec</h1>
      <p>Keep the writing canvas centered around <strong>72ch–76ch</strong> measure with generous vertical rhythm so long-form specs stay scannable.</p>
      <h3>Checklist</h3>
      <ul>
        <li>Clear distinction between <u>Owned</u> and <u>Shared with me</u> documents</li>
        <li>Visible save state in the top bar at all times</li>
      </ul>
    `,
  });

  await store.upsertShare(designSystem.id, 'user-sam', 'alex@ajaia.demo', 'viewer');
}
