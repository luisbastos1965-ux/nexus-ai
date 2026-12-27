export type ModuleId = 'M1' | 'M2' | 'M3' | 'M4' | 'M5' | 'M6';
export type ModuleFilter = ModuleId | 'ALL';
export type SourceType = 'manual' | 'sebenta' | 'guiao_recuperacao' | 'ficha';

export interface ModuleChunk {
  id: string;
  moduleId: ModuleId;
  theme: string;
  sourceTitle: string;
  sourceType: SourceType;
  pageOrSection: string;
  keywords: string[];
  content: string;
  competencyRef?: string;
  assessmentCriteria?: string;
  isRecoveryEssential?: boolean;
}

export interface ModuleRecoveryGuide {
  overview: string;
  minimumCriteria: string[];
  requiredEvidences: string[];
}

export interface ModuleDataset {
  moduleId: ModuleId;
  title: string;
  hours: number;
  themes: { themeId: string; title: string }[];
  recoveryGuide: ModuleRecoveryGuide;
  chunks: ModuleChunk[];
}

export interface SearchHit {
  chunk: ModuleChunk;
  score: number;
  citationLabel: string;
}
