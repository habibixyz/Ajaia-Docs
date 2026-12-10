import { useState, useRef, type DragEvent } from 'react';
import { Upload, X, FileText, AlertCircle } from 'lucide-react';
import type { DocumentDetail } from '../../shared/types';
import { api, ApiError } from '../api';

interface FileImportModalProps {
  mode: 'new-doc' | 'into-draft';
  documentId?: string;
  onClose: () => void;
  onImported: (doc: DocumentDetail, warnings: string[]) => void;
}

const ACCEPTED_EXTENSIONS = ['.txt', '.md', '.docx'];

export function FileImportModal({
  mode,
  documentId,
  onClose,
  onImported,
}: FileImportModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [insertMode, setInsertMode] = useState<'append' | 'replace'>('append');
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const validateClientFile = (file: File): string | null => {
    const ext = file.name.includes('.') ? `.${file.name.split('.').pop()?.toLowerCase()}` : '';
    if (!ACCEPTED_EXTENSIONS.includes(ext)) {
      return `Unsupported file type "${ext || 'unknown'}". Supported formats: .txt, .md, and .docx.`;
    }
    if (file.size === 0) {
      return 'The selected file is empty.';
    }
    if (file.size > 5 * 1024 * 1024) {
      return 'File exceeds the 5 MB upload limit.';
    }
    return null;
  };

  const handlePickFile = (file: File | undefined) => {
    if (!file) return;
    const validationError = validateClientFile(file);
    if (validationError) {
      setError(validationError);
      setSelectedFile(null);
      return;
    }
    setError(null);
    setSelectedFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    handlePickFile(e.dataTransfer.files?.[0]);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setError(null);
    try {
      const res =
        mode === 'new-doc'
          ? await api.importNewDocument(selectedFile)
          : await api.importIntoDocument(documentId!, selectedFile, insertMode);
      onImported(res.document, res.warnings);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4 backdrop-blur-[1px]">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {mode === 'new-doc' ? 'Import file as new document' : 'Import file into draft'}
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Supported formats: <span className="font-medium text-slate-700">.txt, .md, .docx</span> (max 5 MB)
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

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          className={`cursor-pointer rounded-xl border-2 border-dashed p-8 text-center transition ${
            dragging
              ? 'border-blue-500 bg-blue-50/70'
              : 'border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".txt,.md,.docx"
            className="hidden"
            onChange={(e) => handlePickFile(e.target.files?.[0])}
          />
          <div className="mx-auto mb-3 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white text-blue-600 shadow-xs">
            <Upload className="h-5 w-5" />
          </div>
          {selectedFile ? (
            <div className="flex items-center justify-center gap-2 text-sm font-medium text-slate-900">
              <FileText className="h-4 w-4 text-blue-600" />
              <span>{selectedFile.name}</span>
              <span className="text-xs font-normal text-slate-500">
                ({Math.max(1, Math.round(selectedFile.size / 1024))} KB)
              </span>
            </div>
          ) : (
            <>
              <p className="text-sm font-medium text-slate-700">
                Drop a file here, or <span className="text-blue-600">browse</span>
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Headings, lists, bold, italic, and underline are converted into editable rich text.
              </p>
            </>
          )}
        </div>

        {mode === 'into-draft' && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Import Behavior
            </div>
            <div className="flex gap-3 text-sm">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="radio"
                  name="insertMode"
                  checked={insertMode === 'append'}
                  onChange={() => setInsertMode('append')}
                />
                <span>Append to current draft</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="radio"
                  name="insertMode"
                  checked={insertMode === 'replace'}
                  onChange={() => setInsertMode('replace')}
                />
                <span>Replace document content</span>
              </label>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-6 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!selectedFile || uploading}
            onClick={handleUpload}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-50"
          >
            {uploading
              ? 'Importing...'
              : mode === 'new-doc'
                ? 'Import & Open Document'
                : 'Import into Draft'}
          </button>
        </div>
      </div>
    </div>
  );
}
