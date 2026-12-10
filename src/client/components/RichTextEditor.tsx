import { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Placeholder from '@tiptap/extension-placeholder';
import {
  ArrowLeft,
  Bold,
  Check,
  Code,
  Download,
  Eye,
  FileUp,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Quote,
  Redo2,
  RemoveFormatting,
  Save,
  Share2,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
  AlertCircle,
} from 'lucide-react';
import type { DocumentDetail, DocumentShare } from '../../shared/types';
import { api, ApiError } from '../api';
import { FileImportModal } from './FileImportModal';
import { ShareModal } from './ShareModal';

interface RichTextEditorProps {
  doc: DocumentDetail;
  currentUserId: string;
  onBack: () => void;
  onDocUpdated: (updated: DocumentDetail) => void;
}

type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

export function RichTextEditor({
  doc,
  currentUserId,
  onBack,
  onDocUpdated,
}: RichTextEditorProps) {
  const canEdit = doc.accessRole === 'owner' || doc.accessRole === 'editor';

  const [title, setTitle] = useState(doc.title);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);

  const lastSavedRef = useRef({ title: doc.title, contentHtml: doc.contentHtml });
  const pendingHtmlRef = useRef(doc.contentHtml);
  const pendingTitleRef = useRef(doc.title);
  const saveTimerRef = useRef<number | null>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Underline,
      Placeholder.configure({
        placeholder: 'Start writing, or import a .txt, .md, or .docx file...',
      }),
    ],
    content: doc.contentHtml,
    editable: canEdit,
    onUpdate: ({ editor: ed }) => {
      if (!canEdit) return;
      const html = ed.getHTML();
      pendingHtmlRef.current = html;
      setSaveState('dirty');
      setSaveError(null);
      scheduleAutoSave();
    },
  });

  // Sync editor when opening a different doc or updating editable permission
  useEffect(() => {
    setTitle(doc.title);
    pendingTitleRef.current = doc.title;
    pendingHtmlRef.current = doc.contentHtml;
    lastSavedRef.current = { title: doc.title, contentHtml: doc.contentHtml };
    setSaveState('saved');
    setSaveError(null);

    if (editor) {
      editor.setEditable(canEdit);
      if (editor.getHTML() !== doc.contentHtml) {
        editor.commands.setContent(doc.contentHtml, false);
      }
    }
  }, [doc.id, canEdit, editor]);

  const flushSave = async (overrideTitle?: string, overrideHtml?: string) => {
    if (!canEdit) return;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    const nextTitle = (overrideTitle ?? pendingTitleRef.current).trim() || 'Untitled Document';
    const nextHtml = overrideHtml ?? pendingHtmlRef.current;

    if (
      nextTitle === lastSavedRef.current.title &&
      nextHtml === lastSavedRef.current.contentHtml
    ) {
      setSaveState('saved');
      return;
    }

    setSaveState('saving');
    setSaveError(null);
    try {
      const res = await api.updateDocument(doc.id, {
        title: nextTitle,
        contentHtml: nextHtml,
      });
      lastSavedRef.current = {
        title: res.document.title,
        contentHtml: res.document.contentHtml,
      };
      setTitle(res.document.title);
      pendingTitleRef.current = res.document.title;
      setSaveState('saved');
      onDocUpdated(res.document);
    } catch (err) {
      setSaveState('error');
      setSaveError(err instanceof ApiError ? err.message : 'Failed to save changes.');
    }
  };

  const scheduleAutoSave = () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      void flushSave();
    }, 800);
  };

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  // Ctrl+S / Cmd+S shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void flushSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleTitleChange = (val: string) => {
    setTitle(val);
    pendingTitleRef.current = val;
    setSaveState('dirty');
    scheduleAutoSave();
  };

  const handleBack = async () => {
    if (saveState === 'dirty') {
      await flushSave();
    }
    onBack();
  };

  const handleImportedIntoDraft = (updatedDoc: DocumentDetail, warnings: string[]) => {
    setShowImportModal(false);
    setImportWarnings(warnings);
    pendingHtmlRef.current = updatedDoc.contentHtml;
    pendingTitleRef.current = updatedDoc.title;
    lastSavedRef.current = {
      title: updatedDoc.title,
      contentHtml: updatedDoc.contentHtml,
    };
    if (editor) {
      editor.commands.setContent(updatedDoc.contentHtml, false);
    }
    setSaveState('saved');
    onDocUpdated(updatedDoc);
  };

  const handleSharesUpdated = (shares: DocumentShare[]) => {
    onDocUpdated({
      ...doc,
      shares,
      shareCount: shares.length,
    });
  };

  const plainWordCount = editor
    ? editor
        .getText()
        .trim()
        .split(/\s+/)
        .filter(Boolean).length
    : 0;

  return (
    <div className="min-h-screen bg-slate-100/80 flex flex-col">
      {/* Top Document Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              title="Back to Workspace"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Docs</span>
            </button>

            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={title}
                disabled={!canEdit}
                onChange={(e) => handleTitleChange(e.target.value)}
                onBlur={() => void flushSave()}
                placeholder="Untitled Document"
                aria-label="Document title"
                className="w-full truncate rounded-md border border-transparent bg-transparent px-2 py-1 text-base font-semibold text-slate-900 hover:border-slate-200 focus:border-blue-500 focus:bg-white focus:outline-none disabled:cursor-default disabled:hover:border-transparent"
              />
              <div className="flex items-center gap-2 px-2 text-xs text-slate-500">
                <span>
                  {doc.accessRole === 'owner'
                    ? 'Owned by you'
                    : `Shared by ${doc.ownerName} (${doc.accessRole})`}
                </span>
                <span>•</span>
                {saveState === 'saving' && (
                  <span className="inline-flex items-center gap-1 text-blue-600">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Saving...
                  </span>
                )}
                {saveState === 'saved' && (
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <Check className="h-3 w-3" />
                    Saved
                  </span>
                )}
                {saveState === 'dirty' && <span className="text-amber-600">Unsaved changes</span>}
                {saveState === 'error' && <span className="text-red-600">Save failed</span>}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => void flushSave()}
                  disabled={saveState === 'saving'}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  title="Save now (Ctrl+S)"
                >
                  <Save className="h-4 w-4" />
                  <span className="hidden md:inline">Save</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowImportModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  title="Import .txt, .md, or .docx into this draft"
                >
                  <FileUp className="h-4 w-4" />
                  <span className="hidden md:inline">Import</span>
                </button>
              </>
            )}

            <a
              href={`/api/documents/${encodeURIComponent(doc.id)}/export`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              title="Export as Markdown (.md)"
            >
              <Download className="h-4 w-4" />
              <span className="hidden md:inline">Export .md</span>
            </a>

            <button
              type="button"
              onClick={() => setShowShareModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
            >
              <Share2 className="h-4 w-4" />
              <span>Share</span>
              {doc.shares.length > 0 && (
                <span className="rounded-full bg-blue-500 px-1.5 py-0.5 text-[11px] leading-none">
                  {doc.shares.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Formatting Toolbar */}
        {canEdit && editor && (
          <div className="border-t border-slate-100 bg-slate-50/90 px-4 py-1.5">
            <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-1">
              <ToolbarBtn
                label="Undo"
                onClick={() => editor.chain().focus().undo().run()}
                disabled={!editor.can().undo()}
              >
                <Undo2 className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn
                label="Redo"
                onClick={() => editor.chain().focus().redo().run()}
                disabled={!editor.can().redo()}
              >
                <Redo2 className="h-4 w-4" />
              </ToolbarBtn>

              <Divider />

              <button
                type="button"
                onClick={() => editor.chain().focus().setParagraph().run()}
                className={`rounded-md px-2 py-1 text-xs font-medium transition ${
                  editor.isActive('paragraph')
                    ? 'bg-blue-100 text-blue-800'
                    : 'text-slate-700 hover:bg-slate-200/70'
                }`}
              >
                Normal
              </button>
              <ToolbarBtn
                label="Heading 1"
                active={editor.isActive('heading', { level: 1 })}
                onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
              >
                <Heading1 className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn
                label="Heading 2"
                active={editor.isActive('heading', { level: 2 })}
                onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
              >
                <Heading2 className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn
                label="Heading 3"
                active={editor.isActive('heading', { level: 3 })}
                onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
              >
                <Heading3 className="h-4 w-4" />
              </ToolbarBtn>

              <Divider />

              <ToolbarBtn
                label="Bold (Ctrl+B)"
                active={editor.isActive('bold')}
                onClick={() => editor.chain().focus().toggleBold().run()}
              >
                <Bold className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn
                label="Italic (Ctrl+I)"
                active={editor.isActive('italic')}
                onClick={() => editor.chain().focus().toggleItalic().run()}
              >
                <Italic className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn
                label="Underline (Ctrl+U)"
                active={editor.isActive('underline')}
                onClick={() => editor.chain().focus().toggleUnderline().run()}
              >
                <UnderlineIcon className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn
                label="Strikethrough"
                active={editor.isActive('strike')}
                onClick={() => editor.chain().focus().toggleStrike().run()}
              >
                <Strikethrough className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn
                label="Inline Code"
                active={editor.isActive('code')}
                onClick={() => editor.chain().focus().toggleCode().run()}
              >
                <Code className="h-4 w-4" />
              </ToolbarBtn>

              <Divider />

              <ToolbarBtn
                label="Bulleted List"
                active={editor.isActive('bulletList')}
                onClick={() => editor.chain().focus().toggleBulletList().run()}
              >
                <List className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn
                label="Numbered List"
                active={editor.isActive('orderedList')}
                onClick={() => editor.chain().focus().toggleOrderedList().run()}
              >
                <ListOrdered className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn
                label="Quote"
                active={editor.isActive('blockquote')}
                onClick={() => editor.chain().focus().toggleBlockquote().run()}
              >
                <Quote className="h-4 w-4" />
              </ToolbarBtn>

              <Divider />

              <ToolbarBtn
                label="Clear Formatting"
                onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
              >
                <RemoveFormatting className="h-4 w-4" />
              </ToolbarBtn>
            </div>
          </div>
        )}
      </header>

      {/* Banners */}
      <div className="mx-auto w-full max-w-4xl px-4 pt-5 space-y-2">
        {!canEdit && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
            <Eye className="h-4 w-4 shrink-0 text-amber-700" />
            <span>
              <strong>View-only access:</strong> You can read and export this document, but only the owner ({doc.ownerName}) or editors can make changes.
            </span>
          </div>
        )}

        {saveError && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{saveError}</span>
            </div>
            <button
              type="button"
              onClick={() => void flushSave()}
              className="rounded-md bg-red-100 px-2.5 py-1 text-xs font-medium text-red-800 hover:bg-red-200"
            >
              Retry
            </button>
          </div>
        )}

        {importWarnings.length > 0 && (
          <div className="flex items-start justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-800">
            <div>
              <strong>Import notice:</strong> {importWarnings.join(' ')}
            </div>
            <button
              type="button"
              onClick={() => setImportWarnings([])}
              className="font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* Paper Sheet Canvas */}
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6">
        <div className="rounded-2xl border border-slate-200/90 bg-white px-6 py-8 shadow-sm sm:px-14 sm:py-12">
          <EditorContent editor={editor} />
        </div>
        <div className="mt-3 flex items-center justify-between px-2 text-xs text-slate-500">
          <span>
            {doc.sourceFileName ? `Imported from ${doc.sourceFileName}` : 'Rich text saved automatically'}
          </span>
          <span>{plainWordCount} {plainWordCount === 1 ? 'word' : 'words'}</span>
        </div>
      </main>

      {showShareModal && (
        <ShareModal
          doc={doc}
          currentUserId={currentUserId}
          onClose={() => setShowShareModal(false)}
          onSharesUpdated={handleSharesUpdated}
        />
      )}

      {showImportModal && (
        <FileImportModal
          mode="into-draft"
          documentId={doc.id}
          onClose={() => setShowImportModal(false)}
          onImported={handleImportedIntoDraft}
        />
      )}
    </div>
  );
}

function Divider() {
  return <span className="mx-1 h-5 w-px bg-slate-200" />;
}

function ToolbarBtn({
  children,
  label,
  active = false,
  disabled = false,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-md p-1.5 transition disabled:opacity-35 ${
        active
          ? 'bg-blue-100 text-blue-800'
          : 'text-slate-700 hover:bg-slate-200/70'
      }`}
    >
      {children}
    </button>
  );
}
