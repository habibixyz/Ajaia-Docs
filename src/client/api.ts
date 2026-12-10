import type {
  DocumentDetail,
  DocumentShare,
  DocumentSummary,
  ShareRole,
  UserPublic,
} from '../shared/types';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers ?? {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, (data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getMe() {
    return request<{ user: UserPublic | null; demoUsers: UserPublic[] }>('/api/auth/me');
  },
  login(email: string, password: string) {
    return request<{ user: UserPublic }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },
  register(name: string, email: string, password: string) {
    return request<{ user: UserPublic }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
  },
  demoSwitch(userId: string) {
    return request<{ user: UserPublic }>('/api/auth/demo-switch', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
  },
  logout() {
    return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },
  listUsers() {
    return request<{ users: UserPublic[] }>('/api/users');
  },
  listDocuments() {
    return request<{ documents: DocumentSummary[] }>('/api/documents');
  },
  createDocument(title?: string, contentHtml?: string) {
    return request<{ document: DocumentDetail }>('/api/documents', {
      method: 'POST',
      body: JSON.stringify({ title, contentHtml }),
    });
  },
  getDocument(id: string) {
    return request<{ document: DocumentDetail }>(`/api/documents/${encodeURIComponent(id)}`);
  },
  updateDocument(id: string, patch: { title?: string; contentHtml?: string }) {
    return request<{ document: DocumentDetail }>(`/api/documents/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },
  deleteDocument(id: string) {
    return request<{ ok: boolean }>(`/api/documents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
  upsertShare(docId: string, email: string, role: ShareRole) {
    return request<{ shares: DocumentShare[] }>(
      `/api/documents/${encodeURIComponent(docId)}/shares`,
      {
        method: 'POST',
        body: JSON.stringify({ email, role }),
      }
    );
  },
  removeShare(docId: string, userId: string) {
    return request<{ shares: DocumentShare[] }>(
      `/api/documents/${encodeURIComponent(docId)}/shares/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    );
  },
  importNewDocument(file: File) {
    const form = new FormData();
    form.append('file', file);
    return request<{ document: DocumentDetail; warnings: string[] }>('/api/documents/import', {
      method: 'POST',
      body: form,
    });
  },
  importIntoDocument(docId: string, file: File, mode: 'append' | 'replace') {
    const form = new FormData();
    form.append('file', file);
    form.append('mode', mode);
    return request<{ document: DocumentDetail; warnings: string[] }>(
      `/api/documents/${encodeURIComponent(docId)}/import`,
      {
        method: 'POST',
        body: form,
      }
    );
  },
};
