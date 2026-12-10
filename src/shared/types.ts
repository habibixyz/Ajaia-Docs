export type ShareRole = 'viewer' | 'editor';

export type DocumentAccessRole = 'owner' | ShareRole;

export interface UserPublic {
  id: string;
  email: string;
  name: string;
  avatarColor: string;
  roleLabel: string;
}

export interface DocumentShare {
  id: string;
  documentId: string;
  userId: string;
  userName: string;
  userEmail: string;
  avatarColor: string;
  role: ShareRole;
  createdAt: string;
}

export interface DocumentSummary {
  id: string;
  title: string;
  excerpt: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  ownerAvatarColor: string;
  accessRole: DocumentAccessRole;
  shareCount: number;
  sourceFileName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentDetail extends DocumentSummary {
  contentHtml: string;
  shares: DocumentShare[];
}

export interface ImportedFileResult {
  title: string;
  contentHtml: string;
  sourceFileName: string;
  warnings: string[];
}
