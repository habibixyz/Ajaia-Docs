import { useEffect, useState, type FormEvent } from 'react';
import { Trash2, UserPlus, X, ShieldCheck, AlertCircle } from 'lucide-react';
import type { DocumentDetail, DocumentShare, ShareRole, UserPublic } from '../../shared/types';
import { api, ApiError } from '../api';
import { Avatar } from './Avatar';

interface ShareModalProps {
  doc: DocumentDetail;
  currentUserId: string;
  onClose: () => void;
  onSharesUpdated: (shares: DocumentShare[]) => void;
}

export function ShareModal({ doc, currentUserId, onClose, onSharesUpdated }: ShareModalProps) {
  const isOwner = doc.ownerId === currentUserId;
  const [workspaceUsers, setWorkspaceUsers] = useState<UserPublic[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<ShareRole>('editor');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listUsers()
      .then((res) => setWorkspaceUsers(res.users))
      .catch(() => {});
  }, []);

  const shareableSuggestions = workspaceUsers.filter(
    (u) => u.id !== doc.ownerId && !doc.shares.some((s) => s.userId === u.id)
  );

  const handleShare = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.upsertShare(doc.id, email.trim(), role);
      onSharesUpdated(res.shares);
      setEmail('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to share document.');
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (share: DocumentShare, nextRole: ShareRole) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.upsertShare(doc.id, share.userEmail, nextRole);
      onSharesUpdated(res.shares);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update permission.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (targetUserId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.removeShare(doc.id, targetUserId);
      onSharesUpdated(res.shares);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to remove collaborator.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4 backdrop-blur-[1px]">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-slate-900">Share “{doc.title}”</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              {isOwner
                ? 'Grant workspace teammates Editor or Viewer access.'
                : `Owned by ${doc.ownerName}. Only the owner can change sharing settings.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {isOwner && (
          <form onSubmit={handleShare} className="mb-5">
            <div className="flex gap-2">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teammate@ajaia.demo"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as ShareRole)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                <option value="editor">Editor</option>
                <option value="viewer">Viewer</option>
              </select>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <UserPlus className="h-4 w-4" />
                Share
              </button>
            </div>

            {shareableSuggestions.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-slate-500">Quick add:</span>
                {shareableSuggestions.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setEmail(u.email)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50"
                  >
                    <Avatar name={u.name} color={u.avatarColor} size="sm" />
                    {u.name}
                  </button>
                ))}
              </div>
            )}
          </form>
        )}

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            People with access
          </div>

          {/* Owner row */}
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={doc.ownerName} color={doc.ownerAvatarColor} />
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-slate-900">
                  {doc.ownerName} {doc.ownerId === currentUserId ? '(You)' : ''}
                </div>
                <div className="truncate text-xs text-slate-500">{doc.ownerEmail}</div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-200/80 px-2.5 py-1 text-xs font-medium text-slate-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Owner
            </span>
          </div>

          {doc.shares.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-4 text-center text-sm text-slate-500">
              Not shared with anyone else yet.
            </div>
          ) : (
            doc.shares.map((share) => (
              <div
                key={share.id}
                className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar name={share.userName} color={share.avatarColor} />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-slate-900">
                      {share.userName} {share.userId === currentUserId ? '(You)' : ''}
                    </div>
                    <div className="truncate text-xs text-slate-500">{share.userEmail}</div>
                  </div>
                </div>

                {isOwner ? (
                  <div className="flex items-center gap-1.5">
                    <select
                      value={share.role}
                      disabled={busy}
                      onChange={(e) => handleRoleChange(share, e.target.value as ShareRole)}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700"
                    >
                      <option value="editor">Editor</option>
                      <option value="viewer">Viewer</option>
                    </select>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRevoke(share.userId)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      title="Remove access"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium capitalize text-blue-700">
                    {share.role}
                  </span>
                )}
              </div>
            ))
          )}
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
