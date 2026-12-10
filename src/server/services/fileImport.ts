import path from 'node:path';
import mammoth from 'mammoth';
import { marked } from 'marked';
import type { ImportedFileResult } from '../../shared/types';
import { escapeHtml, sanitizeDocumentHtml } from './sanitize';

export const SUPPORTED_FILE_EXTENSIONS = ['.txt', '.md', '.docx'] as const;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export class FileImportError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string
  ) {
    super(message);
    this.name = 'FileImportError';
  }
}

function titleFromFilename(filename: string): string {
  const base = path.basename(filename, path.extname(filename)).trim();
  const normalized = base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return normalized || 'Imported Document';
}

function plainTextToHtml(text: string): string {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return '<p></p>';
  }

  const blocks = normalized.split(/\n{2,}/);
  return blocks
    .map((block) => {
      const lines = block.split('\n').map((line) => escapeHtml(line));
      return `<p>${lines.join('<br>')}</p>`;
    })
    .join('');
}

export async function parseUploadedFile(file: {
  originalname: string;
  size: number;
  buffer: Buffer;
}): Promise<ImportedFileResult> {
  if (!file || !file.originalname) {
    throw new FileImportError(400, 'No file was provided.');
  }

  if (file.size === 0 || file.buffer.length === 0) {
    throw new FileImportError(400, 'The uploaded file is empty.');
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    throw new FileImportError(413, 'File exceeds the 5 MB upload limit.');
  }

  const ext = path.extname(file.originalname).toLowerCase();
  if (!SUPPORTED_FILE_EXTENSIONS.includes(ext as (typeof SUPPORTED_FILE_EXTENSIONS)[number])) {
    throw new FileImportError(
      400,
      `Unsupported file type "${ext || 'unknown'}". Supported formats: .txt, .md, and .docx.`
    );
  }

  const fallbackTitle = titleFromFilename(file.originalname);
  const warnings: string[] = [];

  if (ext === '.txt') {
    const text = file.buffer.toString('utf8');
    const contentHtml = sanitizeDocumentHtml(plainTextToHtml(text));
    return {
      title: fallbackTitle,
      contentHtml,
      sourceFileName: file.originalname,
      warnings,
    };
  }

  if (ext === '.md') {
    const markdown = file.buffer.toString('utf8');
    const rendered = await marked.parse(markdown, { async: true, gfm: true, breaks: false });
    const contentHtml = sanitizeDocumentHtml(rendered);
    return {
      title: fallbackTitle,
      contentHtml,
      sourceFileName: file.originalname,
      warnings,
    };
  }

  // .docx via mammoth
  try {
    const result = await mammoth.convertToHtml({ buffer: file.buffer });
    for (const msg of result.messages) {
      if (msg.type === 'warning' && msg.message) {
        warnings.push(msg.message);
      }
    }
    const contentHtml = sanitizeDocumentHtml(result.value);
    return {
      title: fallbackTitle,
      contentHtml,
      sourceFileName: file.originalname,
      warnings: warnings.slice(0, 5),
    };
  } catch {
    throw new FileImportError(
      400,
      'Could not parse this .docx file. Please verify it is a valid Word (.docx) document.'
    );
  }
}
