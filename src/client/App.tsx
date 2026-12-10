import { useCallback, useEffect, useState } from 'react';
import { Loader2, AlertCircle } from 'lucide-react';
import type { DocumentDetail, DocumentSummary, UserPublic } from '../shared/types';
import { api, ApiError } from './api';
import { AuthScreen } from './components/AuthScreen';
import { Dashboard } from './components/Dashboard';
import { RichTextEditor } from './components/RichTextEditor';

function readHashDocId(): string | null {
  const match = window.location.hash.match(/^#\/doc\/([^/]+)$/);
  return match ? decodeURIComponent(match[1]) : null;
}

function writeHashDocId(docId: string | null) {
  const targetHash = docId ? `#/doc/${encodeURIComponent(docId)}` : '';
  if (window.location.hash !== targetHash) {
    window.location.hash = targetHash;
  }
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserPublic | null>(null);
  const [demoUsers, setDemoUsers] = useState<UserPublic[]>([]);

  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsError, setDocsError] = useState<string | null>(null);

  const [activeDocId, setActiveDocId] = useState<string | null>(() => readHashDocId());
  const [activeDoc, setActiveDoc] = useState<DocumentDetail | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);

  const loadDocuments = useCallback(async () => {
    setDocsLoading(true);
    setDocsError(null);
    try {
      const res = await api.listDocuments();
      setDocuments(res.documents);
    } catch (err) {
      setDocsError(err instanceof ApiError ? err.message : 'Failed to load documents.');
    } finally {
      setDocsLoading(false);
    }
  }, []);

  const openDocument = useCallback(async (docId: string) => {
    setActiveDocId(docId);
    writeHashDocId(docId);
    setDocLoading(true);
    setDocError(null);
    try {
      const res = await api.getDocument(docId);
      setActiveDoc(res.document);
    } catch (err) {
      setActiveDoc(null);
      setDocError(err instanceof ApiError ? err.message : 'Unable to open document.');
    } finally {
      setDocLoading(false);
    }
  }, []);

  useEffect(() => {
    api
      .getMe()
      .then((res) => {
        setCurrentUser(res.user);
        setDemoUsers(res.demoUsers);
      })
      .finally(() => setAuthReady(true));
  }, []);

  useEffect(() => {
    if (!currentUser) {
      setDocuments([]);
      setActiveDoc(null);
      return;
    }
    void loadDocuments();
    if (activeDocId) {
      void openDocument(activeDocId);
    }
  }, [currentUser?.id]);

  // Support browser back/forward navigation between dashboard and documents
  useEffect(() => {
    const onHashChange = () => {
      const nextId = readHashDocId();
      if (!nextId) {
        setActiveDocId(null);
        setActiveDoc(null);
        setDocError(null);
        if (currentUser) void loadDocuments();
      } else if (nextId !== activeDocId && currentUser) {
        void openDocument(nextId);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [activeDocId, currentUser, loadDocuments, openDocument]);

  const handleBackToDashboard = () => {
    setActiveDocId(null);
    setActiveDoc(null);
    setDocError(null);
    writeHashDocId(null);
    void loadDocuments();
  };

  const handleDocUpdated = (updated: DocumentDetail) => {
    setActiveDoc(updated);
    setDocuments((prev) =>
      prev.map((d) =>
        d.id === updated.id
          ? {
              ...d,
              title: updated.title,
              excerpt: updated.excerpt,
              shareCount: updated.shareCount,
              updatedAt: updated.updatedAt,
            }
          : d
      )
    );
  };

  const handleCreatedDocument = (doc: DocumentDetail) => {
    setDocuments((prev) => [doc, ...prev]);
    setActiveDocId(doc.id);
    setActiveDoc(doc);
    writeHashDocId(doc.id);
  };

  const handleDeletedDocument = (docId: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
  };

  const handleSwitchUser = (user: UserPublic) => {
    setActiveDocId(null);
    setActiveDoc(null);
    setDocError(null);
    writeHashDocId(null);
    setCurrentUser(user);
  };

  const handleLogout = async () => {
    await api.logout();
    setActiveDocId(null);
    setActiveDoc(null);
    writeHashDocId(null);
    setCurrentUser(null);
  };

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthScreen
        demoUsers={demoUsers}
        onAuthenticated={(user) => {
          setCurrentUser(user);
          void api.getMe().then((res) => setDemoUsers(res.demoUsers));
        }}
      />
    );
  }

  if (activeDocId) {
    if (docLoading && !activeDoc) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 text-sm text-slate-600">
          <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
          <span>Opening document...</span>
        </div>
      );
    }

    if (docError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
          <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
            <AlertCircle className="mx-auto mb-3 h-8 w-8 text-red-500" />
            <h2 className="text-base font-semibold text-slate-900">Cannot open document</h2>
            <p className="mt-1 text-sm text-slate-600">{docError}</p>
            <button
              type="button"
              onClick={handleBackToDashboard}
              className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Back to Workspace
            </button>
          </div>
        </div>
      );
    }

    if (activeDoc) {
      return (
        <RichTextEditor
          doc={activeDoc}
          currentUserId={currentUser.id}
          onBack={handleBackToDashboard}
          onDocUpdated={handleDocUpdated}
        />
      );
    }
  }

  return (
    <Dashboard
      currentUser={currentUser}
      demoUsers={demoUsers}
      documents={documents}
      loading={docsLoading}
      error={docsError}
      onSwitchUser={handleSwitchUser}
      onLogout={handleLogout}
      onOpenDocument={(id) => void openDocument(id)}
      onCreatedDocument={handleCreatedDocument}
      onDeletedDocument={handleDeletedDocument}
      onRefresh={() => void loadDocuments()}
    />
  );
}
