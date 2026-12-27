import Fuse, { type IFuseOptions } from 'fuse.js';
import type { ModuleChunk, ModuleDataset, ModuleFilter, ModuleId, SearchHit } from './types';

const MODULE_IDS: ModuleId[] = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6'];

const datasetCache = new Map<ModuleId, ModuleDataset>();
const fuseCache = new Map<ModuleFilter, Fuse<ModuleChunk>>();

/**
 * Remove acentos e normaliza espaços para pesquisa robusta no browser
 * (ex.: "socializacao" encontra "socialização", "cidadania" encontra "Cidadania").
 */
export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const FUSE_OPTIONS: IFuseOptions<ModuleChunk> = {
  includeScore: true,
  shouldSort: true,
  threshold: 0.38,
  ignoreLocation: true,
  minMatchCharLength: 2,
  getFn: (chunk, path) => {
    const key = Array.isArray(path) ? path[0] : path;
    const raw = (chunk as unknown as Record<string, unknown>)[key];
    if (Array.isArray(raw)) return raw.map((item) => normalizeText(String(item)));
    return typeof raw === 'string' ? normalizeText(raw) : '';
  },
  keys: [
    { name: 'theme', weight: 0.30 },
    { name: 'keywords', weight: 0.30 },
    { name: 'content', weight: 0.25 },
    { name: 'competencyRef', weight: 0.10 },
    { name: 'assessmentCriteria', weight: 0.05 },
  ],
};

export async function loadModuleDataset(moduleId: ModuleId): Promise<ModuleDataset | null> {
  if (datasetCache.has(moduleId)) {
    return datasetCache.get(moduleId)!;
  }
  try {
    const res = await fetch(`/data/${moduleId.toLowerCase()}.json`, { cache: 'force-cache' });
    if (!res.ok) return null;
    const data = (await res.json()) as ModuleDataset;
    datasetCache.set(moduleId, data);
    fuseCache.delete(moduleId);
    fuseCache.delete('ALL');
    return data;
  } catch {
    return null;
  }
}

export async function getChunksByFilter(filter: ModuleFilter): Promise<ModuleChunk[]> {
  const targets = filter === 'ALL' ? MODULE_IDS : [filter];
  const datasets = await Promise.all(targets.map((id) => loadModuleDataset(id)));
  return datasets.flatMap((ds) => ds?.chunks ?? []);
}

export function formatCitation(chunk: ModuleChunk): string {
  return `[${chunk.moduleId} • ${chunk.theme} • ${chunk.sourceTitle}, ${chunk.pageOrSection}]`;
}

export async function searchKnowledgeBase(
  query: string,
  filter: ModuleFilter = 'ALL',
  options?: { limit?: number; onlyRecoveryEssential?: boolean }
): Promise<SearchHit[]> {
  const limit = options?.limit ?? 5;
  const normalizedQuery = normalizeText(query);
  if (!normalizedQuery) return [];

  let fuse = fuseCache.get(filter);
  if (!fuse) {
    const chunks = await getChunksByFilter(filter);
    fuse = new Fuse(chunks, FUSE_OPTIONS);
    fuseCache.set(filter, fuse);
  }

  const rawHits = fuse.search(normalizedQuery);
  const filtered = options?.onlyRecoveryEssential
    ? rawHits.filter((h) => h.item.isRecoveryEssential)
    : rawHits;

  return filtered.slice(0, limit).map((hit) => ({
    chunk: hit.item,
    score: hit.score ?? 1,
    citationLabel: formatCitation(hit.item),
  }));
}

/**
 * Monta o contexto estritamente ancorado para o WebLLM (ou para exibição direta no fallback local).
 */
export function buildGroundedContext(hits: SearchHit[]): string {
  if (hits.length === 0) {
    return 'SEM_RESULTADOS: Não foram encontrados excertos correspondentes nas fontes carregadas para este módulo.';
  }
  return hits
    .map(
      (hit, i) =>
        `FONTE #${i + 1} ${hit.citationLabel}\n` +
        `Conteúdo: ${hit.chunk.content}\n` +
        (hit.chunk.assessmentCriteria ? `Critério de avaliação: ${hit.chunk.assessmentCriteria}\n` : '')
    )
    .join('\n---\n');
}
