import Fuse, { type IFuseOptions } from 'fuse.js';
import type {
  BlockChunk,
  BlockDataset,
  BlockFilter,
  BlockId,
  ProgramManifest,
  SearchHit,
  SubthemeCode,
} from './types';

export const BLOCK_IDS: BlockId[] = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9'];

let manifestCache: ProgramManifest | null = null;
const datasetCache = new Map<SubthemeCode, BlockDataset>();
const indexCache = new Map<string, SearchIndex>();

// Palavras sem valor de pesquisa (inclui linguagem coloquial de alunos)
const STOPWORDS = new Set(
  (
    'que como qual quais uma uns umas dos das para por com sem sobre entre porque porquê quando onde sao nos nas aos ' +
    'esta este estes estas esse essa isso isto aquilo fala falame falar explica explicar explicame diz dizer dizme ' +
    'pq oq q ai ola tipo cena bue fixe stor stora entao afinal mesmo quero queria saber podes pode consegues ' +
    'sera ser sao foi tem ter mais muito pouco todo toda dele dela meu minha traz trazem faz fazem fica ficam'
  ).split(' ')
);

// Palavras que contam pouco: só desempatam, nunca escolhem o tema sozinhas
const GENERIC_TERMS = new Set(
  (
    'problema problemas acontece acontecem acontecer existe existem existir causa causas consequencia consequencias ' +
    'importante importancia serve servem significa significado coisa coisas exemplo exemplos forma formas ' +
    'principal principais diferenca distincao relacao conceito definicao resumo topicos lista'
  ).split(' ')
);

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Chave fonética PT. O texto já vem sem acentos, por isso "ção" chega aqui como "cao".
function phoneticKey(token: string): string {
  return normalizeText(token)
    .replace(/cao$/, 'sao')
    .replace(/coes$/, 'soes')
    .replace(/sc(?=[ei])/g, 's')
    .replace(/c(?=[ei])/g, 's')
    .replace(/ss|z/g, 's')
    .replace(/m(?=[bp])/g, 'n')
    .replace(/ch/g, 'x')
    .replace(/ph/g, 'f')
    .replace(/h/g, '');
}

function editDistance(a: string, b: string, maxDist = 2): number {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => i);

  for (let j = 1; j <= b.length; j += 1) {
    let prev = dp[0];
    dp[0] = j;
    let minRow = dp[0];

    for (let i = 1; i <= a.length; i += 1) {
      const temp = dp[i];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i] = Math.min(dp[i] + 1, dp[i - 1] + 1, prev + cost);
      prev = temp;
      if (dp[i] < minRow) minRow = dp[i];
    }

    if (minRow > maxDist) return maxDist + 1;
  }

  return dp[a.length];
}

export interface QueryTerm {
  typed: string; // como o aluno escreveu
  term: string; // palavra real do vocabulário
  forms: string[]; // termo + palavras da mesma família
  generic: boolean;
}

export type RankedHit = SearchHit & { queryTerms: QueryTerm[] };

type IndexedDoc = {
  chunk: BlockChunk;
  counts: Map<string, number>;
  keywords: Set<string>;
  heading: Set<string>;
};

type SearchIndex = {
  docs: IndexedDoc[];
  vocab: Map<string, number>; // palavra -> nº de chunks onde aparece
  fuse: Fuse<BlockChunk>;
};

function tokenize(text: string): string[] {
  return normalizeText(text)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function buildIndex(chunks: BlockChunk[]): SearchIndex {
  const vocab = new Map<string, number>();
  const docs = chunks.map((chunk) => {
    const keywords = new Set(tokenize(chunk.keywords.join(' ')));
    const heading = new Set(tokenize(`${chunk.subthemeTitle} ${chunk.pageOrSection}`));
    const counts = new Map<string, number>();
    for (const token of tokenize(`${chunk.content} ${chunk.assessmentCriteria ?? ''}`)) {
      counts.set(token, (counts.get(token) ?? 0) + 1);
    }
    for (const word of new Set([...counts.keys(), ...keywords, ...heading])) {
      vocab.set(word, (vocab.get(word) ?? 0) + 1);
    }
    return { chunk, counts, keywords, heading };
  });
  return { docs, vocab, fuse: new Fuse(chunks, FUSE_OPTIONS) };
}

// Devolve UMA correção: primeiro igualdade fonética, depois a menor distância; desempata pela frequência
function correctToken(token: string, vocab: Map<string, number>): string {
  if (vocab.has(token) || token.length < 5) return token;

  const key = phoneticKey(token);
  const maxDist = token.length >= 8 ? 2 : 1;
  let best = token;
  let bestRank = Infinity;
  let bestFreq = 0;

  for (const [word, freq] of vocab) {
    if (word.length < 4) continue;
    let rank: number;
    if (phoneticKey(word) === key) {
      rank = 0;
    } else {
      if (word[0] !== token[0]) continue;
      rank = editDistance(token, word, maxDist);
      if (rank > maxDist) continue;
    }
    if (rank < bestRank || (rank === bestRank && freq > bestFreq)) {
      best = word;
      bestRank = rank;
      bestFreq = freq;
    }
  }

  return best;
}

// desemprego -> desempregado(s); socializacao -> socializar
function wordFamily(term: string, vocab: Map<string, number>): string[] {
  const stem = term.replace(/(coes|cao|oes|ao|as|os|es|a|o|s)$/, '');
  if (stem.length < 6) {
    return [term, `${term}s`, term.replace(/s$/, '')].filter((w, i) => i === 0 || vocab.has(w));
  }
  const family = [...vocab.keys()].filter(
    (w) => w !== term && w.startsWith(stem) && w.length <= term.length + 4
  );
  return [term, ...family];
}

function analyzeQuery(query: string, vocab: Map<string, number>): QueryTerm[] {
  const tokens = normalizeText(query)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2 && !STOPWORDS.has(t));

  const seen = new Set<string>();
  const out: QueryTerm[] = [];
  for (const typed of tokens) {
    const term = GENERIC_TERMS.has(typed) ? typed : correctToken(typed, vocab);
    if (STOPWORDS.has(term) || seen.has(term)) continue;
    seen.add(term);
    const generic = GENERIC_TERMS.has(term);
    out.push({ typed, term, forms: generic ? [term] : wordFamily(term, vocab), generic });
  }
  return out;
}

// Quanto é que este chunk fala deste termo (0 = nada)
function matchStrength(doc: IndexedDoc, { term, forms }: QueryTerm): number {
  let best = 0;
  for (const form of forms) {
    const tf = doc.counts.get(form) ?? 0;
    const strength =
      (tf ? 1 + tf / (tf + 2) : 0) +
      (doc.keywords.has(form) ? 1.5 : 0) +
      (doc.heading.has(form) ? 0.5 : 0);
    best = Math.max(best, form === term ? strength : strength * 0.75);
  }
  return best;
}

const FUSE_OPTIONS: IFuseOptions<BlockChunk> = {
  includeScore: true,
  shouldSort: true,
  threshold: 0.25,
  ignoreLocation: true,
  minMatchCharLength: 2,
  getFn: (chunk, path) => {
    const key = Array.isArray(path) ? path[0] : path;
    const raw = (chunk as unknown as Record<string, unknown>)[key];
    if (Array.isArray(raw)) return raw.map((item) => normalizeText(String(item)));
    return typeof raw === 'string' ? normalizeText(raw) : '';
  },
  keys: [
    { name: 'subthemeCode', weight: 0.15 },
    { name: 'subthemeTitle', weight: 0.20 },
    { name: 'keywords', weight: 0.30 },
    { name: 'content', weight: 0.25 },
    { name: 'competencyRef', weight: 0.05 },
    { name: 'assessmentCriteria', weight: 0.05 },
  ],
};

type RawBlock = {
  tipo?: string;
  conteudo?: string;
  definicao?: string;
  termo?: string;
  texto?: string;
  autor?: string;
  legenda?: string;
  itens?: string[];
  titulo?: string;
  cabecalhos?: string[];
  linhas?: string[][];
};

type RawSection = {
  ordem?: number;
  titulo?: string;
  blocos?: RawBlock[];
};

const MAX_CHUNK_CHARS = 700;

function blockToText(b: RawBlock): string {
  if (b.tipo === 'conceito') return `${b.termo ?? ''}: ${b.definicao ?? ''}`.trim();
  if (b.tipo === 'citacao') return `${b.texto ?? ''} (${b.autor ?? ''})`.trim();
  if (b.tipo === 'lista' && Array.isArray(b.itens)) return b.itens.join('; ');
  if (b.tipo === 'tabela' && Array.isArray(b.linhas)) {
    return b.linhas.map((row) => row.join(' — ')).join(' | ');
  }
  return b.conteudo ?? b.texto ?? b.legenda ?? '';
}

function sectionsToChunks(
  raw: { seccoes?: RawSection[]; autor?: string; fonteFicheiro?: string },
  code: SubthemeCode,
  blockId: BlockId,
  title: string
): BlockChunk[] {
  const out: BlockChunk[] = [];
  let idx = 0;

  for (const sec of raw.seccoes ?? []) {
    const secLabel = sec.titulo ?? `Secção ${sec.ordem ?? ''}`;
    let buffer: string[] = [];
    let bufferLen = 0;
    let bufferKeywords: string[] = [];

    const flush = () => {
      if (!buffer.length) return;
      idx += 1;
      out.push({
        id: `${code}-c${idx}`,
        blockId,
        subthemeCode: code,
        subthemeTitle: title,
        sourceTitle: raw.fonteFicheiro || title,
        sourceType: 'manual',
        pageOrSection: secLabel,
        keywords: Array.from(new Set(bufferKeywords)),
        content: buffer.join('\n\n'),
      });
      buffer = [];
      bufferLen = 0;
      bufferKeywords = [];
    };

    for (const b of sec.blocos ?? []) {
      const text = blockToText(b).trim();
      if (!text) continue;

      if (b.tipo === 'conceito' && b.termo) {
        bufferKeywords.push(b.termo.trim());
      }

      if (bufferLen > 0 && bufferLen + text.length > MAX_CHUNK_CHARS) {
        flush();
      }

      buffer.push(text);
      bufferLen += text.length;

      if (b.tipo === 'subtitulo' || bufferLen >= MAX_CHUNK_CHARS) {
        flush();
      }
    }

    flush();
  }

  return out;
}

export async function loadProgramManifest(): Promise<ProgramManifest | null> {
  if (manifestCache) return manifestCache;
  try {
    const res = await fetch('/data/manifest.json', { cache: 'force-cache' });
    if (!res.ok) return null;
    manifestCache = (await res.json()) as ProgramManifest;
    return manifestCache;
  } catch {
    return null;
  }
}

// Um ficheiro por tema-problema: public/data/6-1.json
async function loadTopic(code: SubthemeCode): Promise<BlockDataset | null> {
  if (datasetCache.has(code)) return datasetCache.get(code)!;
  try {
    const res = await fetch(`/data/${code.replace('.', '-')}.json`, { cache: 'no-cache' });
    if (!res.ok) return null;
    const raw = await res.json();
    const blockId = `T${code[0]}` as BlockId;
    const title: string =
      raw.subthemes?.find((s: { code: string }) => s.code === code)?.title ??
      raw.title ??
      `TP ${code}`;

    // Dá prioridade a seccoes/blocos para gerar chunks granulares
    const list: Partial<BlockChunk>[] = Array.isArray(raw)
      ? raw
      : Array.isArray(raw.seccoes) && raw.seccoes.length > 0
        ? sectionsToChunks(raw, code, blockId, title)
        : (raw.chunks ?? []);

    const data = {
      ...(Array.isArray(raw) ? {} : raw),
      blockId,
      chunks: list
        .filter((c) => c.content)
        .map((c, i) => ({
          sourceTitle: raw.label ?? raw.fonteFicheiro ?? title,
          sourceType: 'manual',
          pageOrSection: '',
          keywords: [],
          subthemeTitle: title,
          ...c,
          id: c.id ?? `${code}-${i}`,
          blockId,
          subthemeCode: code,
        })) as BlockChunk[],
    } as BlockDataset;

    datasetCache.set(code, data);
    indexCache.clear();
    return data;
  } catch {
    return null;
  }
}

export async function loadBlockDataset(blockId: BlockId, code?: SubthemeCode | 'ALL'): Promise<BlockDataset | null> {
  const n = blockId.slice(1);
  const codes = (code && code !== 'ALL' ? [code] : [`${n}.1`, `${n}.2`, `${n}.3`]) as SubthemeCode[];
  const found = (await Promise.all(codes.map(loadTopic))).filter((d): d is BlockDataset => d !== null);
  if (!found.length) return null;
  return { ...found[0], chunks: found.flatMap((d) => d.chunks) };
}

export async function getChunksByFilter(
  filter: BlockFilter,
  subthemeCode?: SubthemeCode | 'ALL'
): Promise<BlockChunk[]> {
  const targets = filter === 'ALL' ? BLOCK_IDS : [filter];
  const datasets = await Promise.all(targets.map((id) => loadBlockDataset(id, filter === 'ALL' ? 'ALL' : subthemeCode)));
  const allChunks = datasets.flatMap((ds) => ds?.chunks ?? []);

  if (!subthemeCode || subthemeCode === 'ALL' || filter === 'ALL') {
    return allChunks;
  }
  return allChunks.filter((c) => c.subthemeCode === subthemeCode);
}

export function formatCitation(chunk: BlockChunk): string {
  return `[${chunk.blockId} • ${chunk.subthemeCode} • ${chunk.sourceTitle}, ${chunk.pageOrSection}]`;
}

export async function searchKnowledgeBase(
  query: string,
  filter: BlockFilter = 'ALL',
  options?: {
    limit?: number;
    subthemeCode?: SubthemeCode | 'ALL';
    onlyRecoveryEssential?: boolean;
    /** Restringe os chunks ANTES de escolher o subtema dominante (ex.: área ou módulo) */
    where?: (chunk: BlockChunk) => boolean;
  }
): Promise<RankedHit[]> {
  const limit = options?.limit ?? 4;
  const subthemeCode = options?.subthemeCode ?? 'ALL';
  if (!normalizeText(query)) return [];

  const cacheKey = `${filter}:${subthemeCode}`;
  let index = indexCache.get(cacheKey);
  if (!index) {
    const chunks = await getChunksByFilter(filter, subthemeCode);
    index = buildIndex(chunks);
    // não guarda um índice vazio (ex.: falha de rede no primeiro pedido)
    if (chunks.length) indexCache.set(cacheKey, index);
  }

  const queryTerms = analyzeQuery(query, index.vocab);
  if (!queryTerms.length) return [];

  const allowed = (chunk: BlockChunk) =>
    (!options?.onlyRecoveryEssential || Boolean(chunk.isRecoveryEssential)) &&
    (options?.where?.(chunk) ?? true);
  const docs = index.docs.filter((d) => allowed(d.chunk));
  const totalDocs = Math.max(1, docs.length);

  const stats = queryTerms.map((qt) => {
    const strengths = docs.map((d) => matchStrength(d, qt));
    const df = strengths.filter((s) => s > 0).length;
    const idf = Math.log(1 + totalDocs / (1 + df));
    return { qt, strengths, df, weight: idf * (qt.generic ? 0.1 : 1) };
  });

  // Se há termos nucleares, um chunk só entra se falar de pelo menos um deles
  const core = stats.filter((s) => !s.qt.generic && s.df > 0);
  const gate = core.length ? core : stats.filter((s) => s.df > 0);
  const unknownCore = stats.some((s) => !s.qt.generic && s.df === 0);

  // Só sobraram palavras genéricas e o termo principal não existe: melhor tentar o Fuse do que adivinhar
  if (!gate.length || (!core.length && unknownCore)) {
    const main = queryTerms.filter((q) => !q.generic).map((q) => q.term).join(' ');
    if (!main) return [];
    return index.fuse
      .search(main)
      .filter((h) => allowed(h.item))
      .slice(0, limit)
      .map((h) => ({ chunk: h.item, score: h.score ?? 1, citationLabel: formatCitation(h.item), queryTerms }));
  }

  const scored = docs
    .map((doc, i) => ({
      chunk: doc.chunk,
      terms: gate.filter((s) => s.strengths[i] > 0).map((s) => s.qt.term),
      total: stats.reduce((acc, s) => acc + s.strengths[i] * s.weight, 0),
    }))
    .filter((h) => h.terms.length > 0)
    .sort((a, b) => b.total - a.total);

  let results = scored;
  if (filter === 'ALL' && subthemeCode === 'ALL') {
    // Subtema dominante = onde cada termo se CONCENTRA (proporção), para os subtemas grandes não ganharem só pelo tamanho
    const share = new Map<SubthemeCode, number>();
    for (const s of gate) {
      const sum = s.strengths.reduce((a, b) => a + b, 0);
      s.strengths.forEach((strength, i) => {
        if (!strength) return;
        const code = docs[i].chunk.subthemeCode;
        share.set(code, (share.get(code) ?? 0) + (strength / sum) * s.weight);
      });
    }
    const ranked = [...share].sort((a, b) => b[1] - a[1]).map(([code]) => code);
    const best = scored[0]?.total ?? 0;
    // Vários TP: entram os que têm pelo menos metade da força do melhor excerto
    const groups = ranked
      .map((code) => scored.filter((h) => h.chunk.subthemeCode === code))
      .filter((g) => g.length && g[0].total >= best * 0.5)
      .slice(0, 3);
    // Intercala para o limite não ser gasto por um só TP
    results = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => groups.flatMap((g) => (g[i] ? [g[i]] : [])));
  }

  const maxTotal = Math.max(...results.map((h) => h.total), 1);
  return results.slice(0, limit).map((hit) => ({
    chunk: hit.chunk,
    score: 1 - hit.total / maxTotal, // 0 = melhor, como no Fuse
    citationLabel: formatCitation(hit.chunk),
    queryTerms,
  }));
}

export function buildGroundedContext(hits: SearchHit[]): string {
  if (hits.length === 0) {
    return 'SEM_RESULTADOS: Não foram encontrados excertos correspondentes nas fontes carregadas para este tema.';
  }
  return hits
    .map((hit, i) => {
      const content =
        hit.chunk.content.length > 900
          ? `${hit.chunk.content.slice(0, 900)}…`
          : hit.chunk.content;
      return (
        `FONTE #${i + 1} ${hit.citationLabel}\n` +
        `Subtema: ${hit.chunk.subthemeCode} — ${hit.chunk.subthemeTitle}\n` +
        `Conteúdo: ${content}\n` +
        (hit.chunk.assessmentCriteria ? `Critério de avaliação: ${hit.chunk.assessmentCriteria}\n` : '')
      );
    })
    .join('\n---\n');
}