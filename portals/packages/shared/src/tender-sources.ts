export type SourceRole = "tender" | "attachment" | "clarification" | "unknown";
export interface SourceQualification {
  source: string;
  publishedAt?: string;
  scope: string;
  relation?: {
    kind: "supplements" | "explains" | "replaces";
    targetId: string;
    note: string;
  };
  id?: string;
  at?: string;
  by?: string;
  reason?: string;
}
export interface TenderSource {
  id: string;
  ownerId: string;
  fileId: string;
  hash: string;
  name: string;
  bytes: number;
  mediaType: string;
  addedAt: string;
  role: SourceRole;
  source: string;
  publishedAt?: string;
  scope: string;
  relation?: {
    kind: "supplements" | "explains" | "replaces";
    targetId: string;
    note: string;
  };
  qualifications?: SourceQualification[];
  adoptedBy: string[];
  historical?: boolean;
}
export interface SourceAdoption {
  schemaVersion: 1;
  sourceIds: string[];
  hashes: Record<string, string>;
  qualifications?: Record<string, SourceQualification>;
  at?: string;
  by?: string;
  reason?: string;
  requiresReview?: boolean;
}
export interface TenderSourcesView {
  schemaVersion: 1;
  rootId: string;
  revision: number;
  adoptionRevision: number;
  mainSourceId?: string;
  locked: boolean;
  lock?: { at: string; by: string; versionId: string; reason: string };
  conflicts: string[];
  items: TenderSource[];
  adoption: SourceAdoption;
  frozen: boolean;
}
