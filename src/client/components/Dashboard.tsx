import { useMemo, useState } from 'react';
import {
  FilePlus2,
  FileText,
  FileUp,
  LogOut,
  Search,
  Share2,
  Trash2,
  Users,
  Lock,
  Pencil,
  Eye,
  AlertCircle,
} from 'lucide-react';
import type { DocumentDetail, DocumentSummary, UserPublic } from '../../shared/types';
import { api, ApiError } from '../api';
import { Avatar } from './Avatar';
import { FileImportModal } from './FileImportModal';

interface DashboardProps {
  currentUser: UserPublic;
  demoUsers: UserPublic[];
  documents: DocumentSummary[];
  loading: boolean;
  error: string | null;
  onSwitchUser: (user: UserPublic) => void;
  onLogout: () => void;
  onOpenDocument: (docId: string) => void;
  onCreatedDocument: (doc: DocumentDetail) => void;
  onDeletedDocument: (docId: string) => void;
  onRefresh: () => void;
}

type FilterTab = 'all' | 'owned' | 'shared';

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function Dashboard({
  currentUser,
  demoUsers,
  documents,
  loading,
  error,
  onSwitchUser,
  onLogout,
  onOpenDocument,
  onCreatedDocument,
  onDeletedDocument,
  onRefresh,
}: DashboardProps) {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [switchingId, setSwitchingId] = useState<string | null>(null);

  const ownedCount = useMemo(
    () => documents.filter((d) => d.accessRole === 'owner').length,
    [documents]
  );
  const sharedCount = useMemo(
    () => documents.filter((d) => d.accessRole !== 'owner').length,
    [documents]
  );

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return documents.filter((doc) => {
      if (filter === 'owned' && doc.accessRole !== 'owner') return false;
      if (filter === 'shared' && doc.accessRole === 'owner') return false;
      if (q) {
        return (
          doc.title.toLowerCase().includes(q) ||
          doc.excerpt.toLowerCase().includes(q) ||
          doc.ownerName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [documents, filter, query]);

  const handleCreateBlank = async () => {
    setCreating(true);
    setActionError(null);
    try {
      const res = await api.createDocument('Untitled Document', '<p></p>');
      onCreatedDocument(res.document);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to create document.');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (doc: DocumentSummary) => {
    if (!window.confirm(`Delete "${doc.title}"? This cannot be undone.`)) return;
    setActionError(null);
    try {
      await api.deleteDocument(doc.id);
      onDeletedDocument(doc.id);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to delete document.');
    }
  };

  const handleQuickSwitch = async (userId: string) => {
    if (userId === currentUser.id) return;
    setSwitchingId(userId);
    setActionError(null);
    try {
      const res = await api.demoSwitch(userId);
      onSwitchUser(res.user);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to switch account.');
    } finally {
      setSwitchingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Navbar */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900">Ajaia Docs</h1>
              <p className="text-xs text-slate-500">Shared team workspace</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Quick Reviewer Account Switcher */}
            {demoUsers.length > 0 && (
              <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Switch User:
                </span>
                {demoUsers.map((u) => {
                  const active = u.id === currentUser.id;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      disabled={switchingId !== null}
                      onClick={() => void handleQuickSwitch(u.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium transition ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200'
                          : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                      }`}
                    >
                      <Avatar name={u.name} color={u.avatarColor} size="sm" />
                      <span className="hidden sm:inline">{u.name.split(' ')[0]}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5">
              <Avatar name={currentUser.name} color={currentUser.avatarColor} size="sm" />
              <div className="hidden text-left md:block">
                <div className="text-xs font-semibold text-slate-900 leading-tight">
                  {currentUser.name}
                </div>
                <div className="text-[11px] text-slate-500 leading-tight">
                  {currentUser.email}
                </div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                title="Sign out"
                className="ml-1 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {/* Hero Action Bar */}
        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">Documents</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Create, import (<code className="text-xs">.txt, .md, .docx</code>), and collaborate across your team.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
            >
              <FileUp className="h-4 w-4 text-slate-600" />
              Import File
            </button>
            <button
              type="button"
              disabled={creating}
              onClick={handleCreateBlank}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
            >
              <FilePlus2 className="h-4 w-4" />
              {creating ? 'Creating...' : 'New Document'}
            </button>
          </div>
        </div>

        {/* Filter Tabs + Search */}
        <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
            <FilterButton
              active={filter === 'all'}
              onClick={() => setFilter('all')}
              label={`All (${documents.length})`}
            />
            <FilterButton
              active={filter === 'owned'}
              onClick={() => setFilter('owned')}
              label={`Owned by me (${ownedCount})`}
            />
            <FilterButton
              active={filter === 'shared'}
              onClick={() => setFilter('shared')}
              label={`Shared with me (${sharedCount})`}
            />
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search titles, content, owners..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
        </div>

        {(error || actionError) && (
          <div className="mb-5 flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{actionError || error}</span>
            </div>
            <button
              type="button"
              onClick={onRefresh}
              className="rounded-md bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-800 hover:bg-red-200"
            >
              Retry
            </button>
          </div>
        )}

        {/* Document List */}
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
              />
            ))}
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center">
            <FileText className="mx-auto mb-3 h-10 w-10 text-slate-300" />
            <h3 className="text-base font-semibold text-slate-900">
              {query ? 'No matching documents' : 'No documents in this view yet'}
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              {query
                ? 'Try clearing your search filter.'
                : filter === 'shared'
                  ? 'Documents shared with you by teammates will appear here.'
                  : 'Create a blank document or import a .txt, .md, or .docx file to get started.'}
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredDocs.map((doc) => {
              const isOwned = doc.accessRole === 'owner';
              return (
                <div
                  key={doc.id}
                  onClick={() => onOpenDocument(doc.id)}
                  className="group relative flex cursor-pointer flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs transition hover:border-blue-300 hover:shadow-md"
                >
                  <div>
                    {/* Ownership / Sharing Badge Row */}
                    <div className="mb-3 flex items-center justify-between gap-2">
                      {isOwned ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
                          {doc.shareCount > 0 ? (
                            <>
                              <Users className="h-3.5 w-3.5" />
                              Owned · Shared ({doc.shareCount})
                            </>
                          ) : (
                            <>
                              <Lock className="h-3.5 w-3.5" />
                              Owned · Private
                            </>
                          )}
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                            doc.accessRole === 'editor'
                              ? 'bg-violet-50 text-violet-700'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {doc.accessRole === 'editor' ? (
                            <Pencil className="h-3 w-3" />
                          ) : (
                            <Eye className="h-3 w-3" />
                          )}
                          Shared · {doc.accessRole === 'editor' ? 'Can edit' : 'View only'}
                        </span>
                      )}

                      {isOwned && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDelete(doc);
                          }}
                          className="rounded-lg p-1.5 text-slate-400 opacity-0 transition hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
                          title="Delete document"
                          aria-label={`Delete ${doc.title}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    <h3 className="line-clamp-2 text-base font-semibold text-slate-900 group-hover:text-blue-700">
                      {doc.title}
                    </h3>
                    <p className="mt-1.5 line-clamp-3 text-sm text-slate-600">{doc.excerpt}</p>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar
                        name={doc.ownerName}
                        color={doc.ownerAvatarColor}
                        size="sm"
                      />
                      <span className="truncate">
                        {isOwned ? 'You' : doc.ownerName}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {doc.sourceFileName && (
                        <span
                          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600"
                          title={`Imported from ${doc.sourceFileName}`}
                        >
                          {doc.sourceFileName.split('.').pop()?.toUpperCase()}
                        </span>
                      )}
                      {doc.shareCount > 0 && !isOwned && (
                        <Share2 className="h-3.5 w-3.5 text-slate-400" />
                      )}
                      <span>{formatRelativeTime(doc.updatedAt)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {showImportModal && (
        <FileImportModal
          mode="new-doc"
          onClose={() => setShowImportModal(false)}
          onImported={(doc) => {
            setShowImportModal(false);
            onCreatedDocument(doc);
          }}
        />
      )}
    </div>
  );
}

function FilterButton({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition sm:text-sm ${
        active
          ? 'bg-slate-900 text-white shadow-2xs'
          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
      }`}
    >
      {label}
    </button>
  );
}
