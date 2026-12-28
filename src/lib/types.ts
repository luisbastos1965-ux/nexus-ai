export type BlockId = 'T1' | 'T2' | 'T3' | 'T4' | 'T5' | 'T6' | 'T7' | 'T8' | 'T9';
export type BlockFilter = BlockId | 'ALL';

export type SubthemeCode =
  | '1.1' | '1.2' | '1.3'
  | '2.1' | '2.2' | '2.3'
  | '3.1' | '3.2' | '3.3'
  | '4.1' | '4.2' | '4.3'
  | '5.1' | '5.2' | '5.3'
  | '6.1' | '6.2' | '6.3'
  | '7.1' | '7.2' | '7.3'
  | '8.1' | '8.2' | '8.3'
  | '9.1' | '9.2' | '9.3';

export type AreaCode = 'PESSOA' | 'SOCIEDADE' | 'MUNDO';
export type UtCode = `UT${BlockId extends `T${infer N}` ? N : never}`;
export type Descriptor = 'A'|'B'|'C'|'D'|'E'|'F'|'G'|'H'|'I'|'J';
export type ModuleCode = 'M1'|'M2'|'M3'|'M4'|'M5'|'M6';
export type Scope = { kind: 'area'; area: AreaCode } | { kind: 'module'; module: ModuleCode };

export const AREAS: Record<AreaCode, { label: string; uts: string }> = {
  PESSOA: { label: 'A Pessoa', uts: 'UT1–UT3' },
  SOCIEDADE: { label: 'A Sociedade', uts: 'UT4–UT6' },
  MUNDO: { label: 'O Mundo', uts: 'UT7–UT9' },
};
export const areaOf = (c: { area?: AreaCode; subthemeCode: SubthemeCode }): AreaCode =>
  c.area ?? (+c.subthemeCode[0] <= 3 ? 'PESSOA' : +c.subthemeCode[0] <= 6 ? 'SOCIEDADE' : 'MUNDO');

export type SourceType = 'manual' | 'sebenta' | 'guiao_recuperacao' | 'ficha';

export interface SubthemeMeta {
  code: SubthemeCode;
  title: string;
}

export interface BlockManifestItem {
  blockId: BlockId;
  label: string;
  subthemes: SubthemeMeta[];
}

export interface ProgramManifest {
  discipline: string;
  blocks: BlockManifestItem[];
}

export interface BlockChunk {
  id: string;
  blockId: BlockId;
  subthemeCode: SubthemeCode;
  subthemeTitle: string;
  sourceTitle: string;
  sourceType: SourceType;
  pageOrSection: string;
  keywords: string[];
  content: string;
  competencyRef?: string;
  assessmentCriteria?: string;
  isRecoveryEssential?: boolean;
  area?: AreaCode;
  utCode?: UtCode;
  competencyDescriptors?: Descriptor[];
  moduleMapping?: ModuleCode[];
}

export interface BlockRecoveryGuide {
  overview: string;
  minimumCriteria: string[];
  requiredEvidences: string[];
}

export interface BlockDataset {
  blockId: BlockId;
  label: string;
  hours?: number;
  subthemes: SubthemeMeta[];
  recoveryGuide: BlockRecoveryGuide;
  chunks: BlockChunk[];
}

export interface QuizOption {
  id: string;
  label: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: QuizOption[];
  correctOptionId: string;
  /** Explicação baseada no excerto de onde saiu a pergunta */
  feedback: string;
  citationId?: string;
}

export interface SearchHit {
  chunk: BlockChunk;
  score: number;
  citationLabel: string;
}