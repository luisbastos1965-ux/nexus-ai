import { formatCitation, getChunksByFilter, loadBlockDataset, normalizeText, searchKnowledgeBase, type QueryTerm } from './rag';
import { areaOf, type BlockChunk, type BlockDataset, type BlockFilter, type QuizQuestion, type Scope, type SubthemeCode } from './types';
import type { ChatCitation } from './storage';

export type QuickActionType = 'summary' | 'concepts' | 'recovery' | 'quiz';

export interface QuickActionDefinition {
  action: QuickActionType;
  label: string;
  description: string;
  requiresBlock?: boolean;
}

export const QUICK_ACTIONS: QuickActionDefinition[] = [
  {
    action: 'summary',
    label: 'Resumo',
    description: 'Síntese corrida dos pontos essenciais do tema.',
  },
  {
    action: 'concepts',
    label: 'Conceitos-chave',
    description: 'Lista dos conceitos estruturantes e definições base.',
  },
  {
    action: 'recovery',
    label: 'Recuperação',
    description: 'Guião com critérios mínimos e evidências exigidas.',
    requiresBlock: true,
  },
  {
    action: 'quiz',
    label: 'Quiz',
    description: 'Questões rápidas de revisão sobre o tema atual.',
  },
];

export interface TutorResponse {
  text: string;
  citations: ChatCitation[];
  engineLabel: 'RAG Local (Fallback)';
  quiz?: QuizQuestion[];
}

const STOPWORDS = new Set(
  'que como qual quais uma uns umas dos das para por com sem sobre entre porque quando onde sao nos nas aos esta este isso fala explica diz distincao diferenca relacao entre o a os as de da do das dos em no na num numa pelo pela'.split(
    ' '
  )
);

const LIST_REQUEST_RE =
  /\b(topicos?|tópicos?|por pontos|lista|enumera|enumerar|esquema|bullets?|alíneas|alineas|resumo em pontos)\b/i;

const COMPARISON_RE =
  /\b(distinc[aã]o|diferen[çc]a|comparar?|compara[çc][aã]o|vs|entre)\b/i;

const LEADING_CONNECTOR_RE =
  /^(assim|ent[aã]o|ora|portanto|logo|contudo|todavia|por[eé]m|mas|ali[aá]s|efetivamente|naturalmente|de facto|por isso|nesse sentido|dessa forma|desta forma)\s*,?\s+/i;

const WEAK_OPENER_RE =
  /^(assim|ent[aã]o|ora|portanto|logo|contudo|todavia|mas|por isso|nesse sentido|da[ií]|a[ií])\b/i;

const VERB_HINT_RE =
  /\b(é|são|era|eram|foi|foram|ser|estar|está|estão|designa|consiste|define|distingue|caracteriza|resulta|representa|permite|determina|implica|integra|forma|formam|constrói|constroem|tenta|influencia|influenciam|apresenta|possui|revela|refere|exprime|torna|existem|existe|podem|pode|devem|deve|faz|fazem|tem|têm)\b/i;

const COMPARISON_SYNONYMS: Record<string, string[]> = {
  homogeneizacao: ['homogeneiz', 'uniformiz', 'padroniz', 'globaliz', 'unico modelo'],
  diversidade: ['diversidad', 'pluralidad', 'multicultural', 'distintos padroes'],
};

function stripLeadingConnector(sentence: string): string {
  const cleaned = sentence.replace(LEADING_CONNECTOR_RE, '').trim();
  if (!cleaned) return sentence;
  return /^[a-zà-öø-ÿ]/.test(cleaned)
    ? `${cleaned.charAt(0).toUpperCase()}${cleaned.slice(1)}`
    : cleaned;
}

function balanceQuotesAndParens(text: string): string {
  let s = text;

  const openQuotes = (s.match(/[“"]/g) ?? []).length;
  const closeQuotes = (s.match(/[”"]/g) ?? []).length;
  if (openQuotes !== closeQuotes) {
    s = s.replace(/[“”"]/g, '');
  }

  const openParens = (s.match(/\(/g) ?? []).length;
  const closeParens = (s.match(/\)/g) ?? []).length;
  if (openParens > closeParens) {
    s = `${s}${')'.repeat(openParens - closeParens)}`;
  }

  return s.replace(/\s+([,.;:!?])/g, '$1').trim();
}

// Substantivos com que as definições dos manuais começam: só contraímos quando o género é conhecido
const FEMININE_HEADS = new Set(
  'taxa ciencia estrategia teoria influencia concentracao intervencao prestacao reparticao ocupacao atividade associacao associacoes parte forma classe lei definicao adocao mudanca conduta existencia caracteristica opiniao organizacao producao parcela relacao garantias responsabilidades ideias'.split(
    ' '
  )
);
const MASCULINE_HEADS = new Set(
  'processo sistema conjunto mecanismo modelo modo movimento regime trabalho termo tempo contrato documento trabalhador campones grupo individuo local custo esquema jovens homens'.split(
    ' '
  )
);

function contractWithA(body: string): string {
  const head = normalizeText(body).split(/\s+/)[0] ?? '';
  const plural = head.endsWith('s') && head !== 'campones';
  if (FEMININE_HEADS.has(head)) return `${plural ? 'às' : 'à'} ${body}`;
  if (MASCULINE_HEADS.has(head)) return `${plural ? 'aos' : 'ao'} ${body}`;
  return `a ${body}`;
}

function glossToProse(sentence: string): string {
  const match = sentence.match(/^([A-ZÁÉÍÓÚÂÊÔÃÕÇ][^:.!?]{1,40}):\s+(.+)$/);
  if (!match) return sentence;

  const term = match[1].trim();
  const body = match[2].trim();
  const bodyNorm = normalizeText(body);
  const bodyLower = `${body.charAt(0).toLowerCase()}${body.slice(1)}`;

  // Ex.: "Os mais significativos são: família, escola..." -> mantém ":" em vez de ", isto é,"
  if (/\b(é|são|era|eram|foi|foram|inclui|incluem)$/i.test(term)) {
    return `${term}: ${bodyLower}`;
  }

  if (
    term.split(/\s+/).length > 4 ||
    VERB_HINT_RE.test(term) ||
    WEAK_OPENER_RE.test(normalizeText(term))
  ) {
    return `${term}, isto é, ${bodyLower}`;
  }

  if (
    /^(e|sao|designa|consiste|define|representa|caracteriza|permite|significa|implica|envolve|refere|traduz|diz respeito)\b/.test(
      bodyNorm
    )
  ) {
    return `${term} ${bodyLower}`;
  }

  const firstWord = normalizeText(term).split(/\s+/)[0] ?? '';
  const isPlural = /s$/.test(firstWord) && !/^(pais|lapis|simples)$/.test(firstWord);

  // Particípios (ex.: "constituídos por...") pedem "são" / "é", não "corresponde(m) a"
  if (/^(constituid|formad|compost|definit|caraterizad|caracterizad|basead)/i.test(bodyNorm)) {
    return `${term} ${isPlural ? 'são' : 'é'} ${bodyLower}`;
  }

  // Evita "corresponde(m) a a ..." ou "corresponde(m) a o ..."
  const verb = isPlural ? 'correspondem' : 'corresponde';
  const complement = /^(a|as|o|os)\s+/i.test(bodyLower) ? bodyLower : contractWithA(bodyLower);

  return `${term} ${verb} ${complement}`;
}

function looksLikeHeading(sentence: string, sectionTitle?: string): boolean {
  const norm = normalizeText(sentence);
  if (sectionTitle && norm === normalizeText(sectionTitle)) return true;

  const hasVerb = VERB_HINT_RE.test(sentence);
  if (!hasVerb && sentence.length < 110) return true;
  if (!hasVerb && sentence.includes(':')) return true;

  return false;
}

function cleanSentence(raw: string, sectionTitle?: string): string {
  let s = raw
    .replace(/\b(Figura|Esquema|Tabela)\s+\d+[^\n.]*\.?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Rejeita blocos de listagem colados com ";;" ou múltiplos ";"
  if (/;;/.test(s) || (s.match(/;/g) ?? []).length >= 2) return '';

  s = s.replace(/^[”"»)\]]+\s*/, '').trim();
  s = balanceQuotesAndParens(s);
  s = glossToProse(s);
  s = balanceQuotesAndParens(s);

  // Rejeita linhas de esquema/diagrama, anáforas e frases com sujeito implícito órfão
  if (/^(esquema|figura|tabela|quadro|diagrama)\s*:/i.test(s)) return '';
  if (/->|\+/.test(s) && s.split(/\s+/).length < 25) return '';
  if (/^pode\s+concluir-se,\s+a\s+partir\s+do\s+exposto/i.test(s)) return '';
  if (/^(pode|podem)\s+ser\s+(entendid|definid|vist|considerad)/i.test(s)) return '';
  if (/^(implica|envolve|permite|pressupõe|pressupoe)\s+/i.test(s)) return '';
  if (/^(estas|estes|essas|esses)\s+atividades\b/i.test(s)) return '';
  if (/^(esta|este|essa|esse)\s+[a-záéíóúâêôãõç]+/i.test(s)) return '';
  // Comparação seguida logo de verbo, sem sujeito: "Contrariamente ao que acontece com X, implica..."
  if (
    /^(contrariamente|ao contrário|diferentemente|à semelhança|tal como)\b.*,\s*(implica|envolve|permite|pressupõe|exige|possibilita|apresenta|tem|é|são)(?=\s)/i.test(
      stripLeadingConnector(s)
    )
  ) {
    return '';
  }

  // Frase que só introduzia uma lista ("..., uma vez que:") fica incompleta em prosa
  if (/:$/.test(s)) return '';

  // Restos de tabela ("... | Teletrabalho — É desempenhado")
  if (/(^|\s)\|\s/.test(s)) return '';

  if (s.length < 28) return '';
  if (looksLikeHeading(s, sectionTitle)) return '';

  return /[.!?…]$/.test(s) ? s : `${s}.`;
}

function splitSentences(text: string, sectionTitle?: string): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  const parts = normalized.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g) ?? [normalized];
  return parts.map((p) => cleanSentence(p, sectionTitle)).filter(Boolean);
}

function sentenceOverlap(a: string, b: string): number {
  const setA = new Set(
    normalizeText(a)
      .split(/\s+/)
      .filter((w) => w.length > 3 && !STOPWORDS.has(w))
  );
  const setB = new Set(
    normalizeText(b)
      .split(/\s+/)
      .filter((w) => w.length > 3 && !STOPWORDS.has(w))
  );
  if (!setA.size || !setB.size) return 0;
  let inter = 0;
  for (const w of setA) if (setB.has(w)) inter += 1;
  return inter / Math.min(setA.size, setB.size);
}

type HitLike = {
  chunk: {
    content: string;
    pageOrSection: string;
    subthemeCode: SubthemeCode;
    subthemeTitle: string;
  };
};

type ComparisonTerm = { raw: string; norm: string };

function extractComparisonTerms(query: string): ComparisonTerm[] {
  const cleaned = query
    .replace(/[?!.,;:()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const match = cleaned.match(/\bentre\s+(.+?)\s+(?:e|ou)\s+(.+)$/i);
  if (match) {
    return [match[1].trim(), match[2].trim()]
      .filter(Boolean)
      .map((raw) => ({ raw, norm: normalizeText(raw) }));
  }

  return cleaned
    .split(/\s+/)
    .filter((t) => t.length > 3 && !STOPWORDS.has(normalizeText(t)))
    .slice(0, 2)
    .map((raw) => ({ raw, norm: normalizeText(raw) }));
}

function expandTermPatterns(termNorm: string): string[] {
  const firstWord = termNorm.split(/\s+/)[0] ?? termNorm;
  const patterns = [termNorm];
  if (firstWord.length > 4) patterns.push(firstWord.slice(0, Math.max(5, firstWord.length - 3)));
  const extras = COMPARISON_SYNONYMS[firstWord];
  if (extras) patterns.push(...extras);
  return Array.from(new Set(patterns));
}

function matchesAnyPattern(textNorm: string, patterns: string[]): boolean {
  return patterns.some((p) => textNorm.includes(p));
}

function selectRelevantSentences(
  hits: HitLike[],
  query: string,
  maxSentences = 7,
  maxTotalChars = 1300,
  queryTerms: QueryTerm[] = []
): string[] {
  // Usa os termos já corrigidos pelo rag.ts; sem eles (ações rápidas), usa a query tal como veio
  const concepts: QueryTerm[] = queryTerms.length
    ? queryTerms
    : normalizeText(query)
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length > 2 && !STOPWORDS.has(t))
        .map((t) => ({ typed: t, term: t, forms: [t], generic: false }));
  const terms = concepts.map((c) => c.term);
  const hasCore = concepts.some((c) => !c.generic);
  const asksWhy = /\b(pq|porque|porqu[eê]|porquê|causas?)(?![a-zà-ú])/i.test(query);
  // Palavra inteira: "existe" não pode bater em "coexistem"
  const mentions = (text: string, c: QueryTerm) =>
    c.forms.some((f) => new RegExp(`\\b${f}\\b`).test(text));

  // Para as comparações, corrige as gralhas também na query
  for (const c of queryTerms) {
    if (c.typed !== c.term) query = normalizeText(query).replace(new RegExp(`\\b${c.typed}\\b`, 'g'), c.term);
  }

  const isComparison = COMPARISON_RE.test(query);
  const pairTerms = isComparison ? extractComparisonTerms(query) : [];
  const pairNorms = pairTerms.map((t) => t.norm);

  type ScoredSentence = { sentence: string; score: number; order: number; norm: string };
  const candidates: ScoredSentence[] = [];
  let order = 0;

  for (const hit of hits) {
    const sectionBoost = normalizeText(`${hit.chunk.subthemeTitle} ${hit.chunk.pageOrSection}`);
    const sectionHits = concepts.reduce(
      (acc, c) => acc + (!c.generic && mentions(sectionBoost, c) ? 1.5 : 0),
      0
    );

    for (const rawSentence of splitSentences(hit.chunk.content, hit.chunk.pageOrSection)) {
      order += 1;
      const norm = normalizeText(rawSentence);
      const matched = concepts.filter((c) => mentions(norm, c));
      const coreMatched = matched.some((c) => !c.generic);
      // A palavra exata vale mais do que um parente ("desempregados")
      const termHits = matched.reduce(
        (acc, c) => acc + (c.generic ? 0.3 : mentions(norm, { ...c, forms: [c.term] }) ? 4 : 3),
        0
      );
      // "O etnocentrismo é..." é a melhor abertura possível
      const opensWithDefinition = concepts.some(
        (c) =>
          !c.generic &&
          new RegExp(`^(o |a |os |as )?${c.term} (e|sao|consiste|designa|compreende|refere)\\b`).test(norm)
      );
      const causeBonus =
        asksWhy && /\b(porque|devido|uma vez que|resulta|provoca|provocando|conduz|levando|permite)\b/.test(norm)
          ? 1.5
          : 0;
      const exactStartBonus = pairNorms.some((t) => new RegExp(`^${t}\\b`).test(norm)) ? 3 : 0;
      const definitionBonus = /\b(e|é|designa|consiste|define|distingue|caracteriza|resulta|corresponde)\b/i.test(
        norm
      )
        ? 1.0
        : 0;
      const isGlossLine = /\bcorrespondem?\s+(a|à|às|ao|aos)(?=\s)/i.test(rawSentence);
      const hasPeripheralCompound =
        /\b(horario|posto|contrato|teletrabalho|trabalho regular|contrato coletivo)\b/.test(norm);
      const askedForCompound = terms.some((q) =>
        /^(horario|posto|contrato|teletrabalho|regular)$/.test(q)
      );
      const compoundPenalty = pairNorms.length > 0 && hasPeripheralCompound && !askedForCompound ? -2.5 : 0;
      const narrativeBonus = !isGlossLine && definitionBonus > 0 ? 1.5 : 0;
      const openerPenalty = WEAK_OPENER_RE.test(norm) ? -1.4 : 0;

      const score =
        termHits +
        exactStartBonus +
        sectionHits * 0.4 +
        definitionBonus +
        narrativeBonus +
        compoundPenalty +
        openerPenalty +
        causeBonus +
        (opensWithDefinition ? 3 : 0);

      // Havendo termo nuclear, a frase tem de o mencionar
      if (terms.length === 0 || (hasCore ? coreMatched : termHits > 0 || sectionHits > 0)) {
        candidates.push({ sentence: rawSentence, score, order, norm });
      }
    }
  }

  if (!candidates.length) {
    for (const hit of hits) {
      for (const sentence of splitSentences(hit.chunk.content, hit.chunk.pageOrSection)) {
        order += 1;
        const norm = normalizeText(sentence);
        candidates.push({ sentence, score: WEAK_OPENER_RE.test(norm) ? 0.2 : 1, order, norm });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.order - b.order);

  const selected: string[] = [];
  let totalChars = 0;

  const tryAdd = (rawSentence: string) => {
    if (selected.length >= maxSentences) return false;
    const candidate = selected.length === 0 ? stripLeadingConnector(rawSentence) : rawSentence;
    if (selected.some((existing) => sentenceOverlap(existing, candidate) >= 0.65)) return false;
    if (totalChars + candidate.length > maxTotalChars && selected.length >= 2) return false;
    selected.push(candidate);
    totalChars += candidate.length + 1;
    return true;
  };

  if (pairNorms.length === 2) {
    const [termA, termB] = pairNorms;
    const patternsA = expandTermPatterns(termA);
    const patternsB = expandTermPatterns(termB);

    const exactA = candidates.filter((c) => c.norm.includes(termA) && !c.norm.includes(termB));
    const exactB = candidates.filter((c) => c.norm.includes(termB) && !c.norm.includes(termA));
    const aboutA = exactA.length
      ? exactA
      : candidates.filter((c) => matchesAnyPattern(c.norm, patternsA) && !c.norm.includes(termB));
    const aboutB = exactB.length
      ? exactB
      : candidates.filter((c) => matchesAnyPattern(c.norm, patternsB) && !c.norm.includes(termA));
    const aboutBoth = candidates.filter((c) => c.norm.includes(termA) && c.norm.includes(termB));

    aboutA.slice(0, 2).forEach((c) => tryAdd(c.sentence));
    aboutB.slice(0, 2).forEach((c) => tryAdd(c.sentence));
    aboutBoth.slice(0, 2).forEach((c) => tryAdd(c.sentence));
  }

  for (const item of candidates) {
    if (selected.length >= maxSentences) break;
    tryAdd(item.sentence);
  }

  return selected;
}

function buildNarrativeParagraphs(sentences: string[], query: string): string[] {
  if (!sentences.length) return [];

  const opener = stripLeadingConnector(sentences[0]);
  const rest = sentences.slice(1).map((s, i) => (i === 0 ? stripLeadingConnector(s) : s));

  if (!rest.length) return [opener];

  const isComparison = COMPARISON_RE.test(query);
  const [termA, termB] = extractComparisonTerms(query);

  if (isComparison && termA && termB) {
    const mid = Math.max(1, Math.ceil(rest.length / 2));
    const p1 = `A relação e a distinção entre ${termA.raw} e ${termB.raw} podem compreender-se a partir dos seus aspetos essenciais. ${opener} ${rest.slice(0, mid).join(' ')}`.trim();
    const p2 = stripLeadingConnector(rest.slice(mid).join(' ').trim());
    return [p1, p2].filter(Boolean);
  }

  const mid = Math.ceil(rest.length / 2);
  const p1 = [opener, ...rest.slice(0, Math.max(1, mid - 1))].join(' ');
  const p2 = stripLeadingConnector(rest.slice(Math.max(1, mid - 1)).join(' '));
  return [p1, p2].filter(Boolean);
}

function finalizeProse(text: string): string {
  return text
    .replace(/\bcorrespondem?\s+a\s+(é|são)\b/gi, '$1')
    .replace(/\bcorrespondem?\s+a\s+(a|as|o|os)\b/gi, (m) => m.replace(/\sa\s+/i, ' ').replace(/\s+$/, ''))
    .replace(/:\s*\./g, '.')
    // "(... 5%.)." -> "(... 5%)."  (preserva "etc.)." e "...).")
    .replace(/(?<!\betc|\.)\.\)\./g, ').')
    .replace(/(^|\n\n)(Assim|Então|Ora|Portanto|Logo|Contudo|Todavia|Mas|Por isso|Nesse sentido),?\s+(\S)/gi, (_, prefix, _c, next: string) => prefix + next.toUpperCase())
    .replace(/([.!?]\s+)(Assim|Então|Ora|Portanto|Logo|Contudo|Todavia|Mas|Por isso|Nesse sentido),?\s+(\S)/gi, (_, prefix, _c, next: string) => prefix + next.toUpperCase())
    .split('\n\n')
    .map((p) => p.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');
}

type Candidate = { chunk: BlockChunk; score: number; citationLabel: string };

const sectionKey = (c: BlockChunk): string => `${c.subthemeCode}|${c.pageOrSection || c.subthemeTitle}`;

// Um hit por secção, para os chips de citação não se repetirem
function uniqueBySection(hits: Candidate[], max: number): Candidate[] {
  const seen = new Map<string, Candidate>();
  for (const h of hits) if (!seen.has(sectionKey(h.chunk))) seen.set(sectionKey(h.chunk), h);
  return [...seen.values()].slice(0, max);
}

function groupBySection(hits: Candidate[]): Candidate[][] {
  const groups = new Map<string, Candidate[]>();
  for (const h of hits) {
    const key = sectionKey(h.chunk);
    groups.set(key, [...(groups.get(key) ?? []), h]);
  }
  return [...groups.values()];
}

// Ações rápidas: alterna entre secções (conceitos primeiro) em vez de ler só o início do TP
function spreadAcrossSections(hits: Candidate[]): Candidate[] {
  const rank = (h: Candidate) =>
    !splitSentences(h.chunk.content, h.chunk.pageOrSection).length ? 2 : h.chunk.keywords.length ? 0 : 1;
  const groups = groupBySection(hits).map((g) =>
    g
      .map((h) => ({ h, r: rank(h) }))
      .sort((a, b) => a.r - b.r)
      .map((x) => x.h)
  );
  const out: Candidate[] = [];
  for (let i = 0; out.length < hits.length; i += 1) {
    for (const g of groups) if (g[i]) out.push(g[i]);
  }
  return out;
}

function extractConcepts(hits: Candidate[], max = 12): string[] {
  const found = new Map<string, string>();
  const add = (term: string) => {
    const clean = term.replace(/\s*\(.*?\)/g, '').trim();
    const key = normalizeText(clean);
    if (clean && !found.has(key) && found.size < max) found.set(key, clean);
  };
  hits.forEach((h) => h.chunk.keywords.forEach(add));

  // Poucas keywords: junta os subtítulos do próprio texto e, por fim, os nomes das secções
  const enough = Math.min(6, max - 1);
  if (found.size < enough) {
    for (const h of hits) {
      for (const line of h.chunk.content.split('\n\n')) {
        if (/^[A-ZÀ-Ú][^.:;!?…|]{3,45}$/.test(line) && line.split(/\s+/).length <= 5) add(line);
      }
    }
  }
  if (found.size < enough) hits.forEach((h) => add(h.chunk.pageOrSection || h.chunk.subthemeTitle));
  return [...found.values()];
}

function buildQuiz(sections: Candidate[][]): string[] {
  const topics = sections.slice(0, 2).map((group) => ({
    name: group[0].chunk.pageOrSection || group[0].chunk.subthemeTitle,
    concepts: extractConcepts(group),
    criteria: group.find((h) => h.chunk.assessmentCriteria)?.chunk.assessmentCriteria,
  }));
  const [a, b = a] = topics;
  if (!a) return [];

  const first = `Explica as ideias centrais de **${a.name}** e apresenta um exemplo prático.`;
  // A segunda pergunta usa sempre um formato diferente da primeira
  const pair = b.concepts.filter((c) => normalizeText(c) !== normalizeText(b.name));
  const second =
    pair.length >= 2
      ? `Relaciona os conceitos de **${pair[0]}** e **${pair[1]}**, mostrando o que os liga e o que os distingue.`
      : b.criteria
        ? `Mostra, com um caso concreto, que cumpres este critério: ${b.criteria}`
        : `Descreve uma situação do dia a dia onde se aplique **${b.name}** e justifica a tua escolha.`;

  return ['### Simulação de Questões', `1. ${first}`, `2. ${second}`];
}

function buildRecoveryGuide(hits: Candidate[], dataset: BlockDataset | null): string[] {
  const codes = Array.from(new Set(hits.map((h) => h.chunk.subthemeCode)));
  const titles = Array.from(new Set(hits.map((h) => h.chunk.subthemeTitle)));
  const sections = groupBySection(hits);
  const names = sections.map((g) => g[0].chunk.pageOrSection || g[0].chunk.subthemeTitle);
  // "enquadramento" vem do JSON do tema; só é fiável quando há um único subtema
  const description =
    codes.length === 1
      ? (dataset as (BlockDataset & { enquadramento?: { descricao?: string } }) | null)?.enquadramento?.descricao
      : undefined;

  const lines = [
    `### Guião de Recuperação — TP ${codes.join(', ')} (${titles.join('; ')})`,
    '**Visão geral:**',
    ...(description ? [description] : []),
    `Temas a rever: ${names.join('; ')}.`,
    '**Pontos essenciais:**',
  ];
  const evidences: string[] = [];

  sections.forEach((group, i) => {
    // Prefere frases que falam de um conceito da secção (evita legendas de figuras)
    const keywords = group.flatMap((h) => h.chunk.keywords).map(normalizeText);
    const all = group.flatMap((h) => splitSentences(h.chunk.content, h.chunk.pageOrSection));
    const onTopic = all.filter((x) => keywords.some((k) => normalizeText(x).includes(k)));
    const sentences = Array.from(new Set(onTopic.length ? onTopic : all)).slice(0, 2);
    if (sentences.length) {
      lines.push(`- **${names[i]}:** ${sentences.map((s) => finalizeProse(stripLeadingConnector(s))).join(' ')}`);
    }
    const concepts = extractConcepts(group, 3);
    if (concepts.length) evidences.push(`- Definir por palavras tuas e exemplificar: ${concepts.join(', ')}.`);
  });

  const criteria = Array.from(
    new Set([
      ...(dataset?.recoveryGuide?.minimumCriteria ?? []),
      ...hits.map((h) => h.chunk.assessmentCriteria ?? ''),
    ])
  ).filter(Boolean);
  if (criteria.length) lines.push('**Critérios de avaliação:**', ...criteria.map((c) => `- ${c}`));

  const required = dataset?.recoveryGuide?.requiredEvidences;
  lines.push(
    required?.length ? '**Evidências a demonstrar:**' : '**Evidências a demonstrar (sugestão de estudo):**',
    ...(required?.length ? required.map((e) => `- ${e}`) : evidences)
  );
  return lines;
}

type Definition = { term: string; definition: string; chunk: BlockChunk };

// Minúscula inicial, sem mexer em siglas ("UNESCO")
const lowerFirst = (t: string): string =>
  /^[A-ZÀ-Ú][a-zà-ú\s]/.test(t) ? `${t.charAt(0).toLowerCase()}${t.slice(1)}` : t;

function tidyDefinition(raw: string): string {
  // Citação seguida de referência bibliográfica: fica só o que está entre aspas
  const quoted = raw.trim().match(/^“([^”]+)”/);
  // Sem o "é/são" inicial: fica no formato "Conceito: definição" e não denuncia a opção certa
  const text = lowerFirst((quoted ? quoted[1] : raw).trim().replace(/^(é|são)\s+/i, ''));
  return /[.!?…]$/.test(text) ? text : `${text}.`;
}

// Conceitos do tema com a respetiva definição, tal como estão nos chunks
function extractDefinitions(hits: Candidate[]): Definition[] {
  const found = new Map<string, Definition>();
  const add = (term: string, definition: string, chunk: BlockChunk) => {
    const name = term.replace(/\s*\(.*\)/, '').trim();
    const key = normalizeText(name);
    if (!found.has(key)) {
      const clean = `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
      found.set(key, { term: clean, definition: tidyDefinition(definition), chunk });
    }
  };

  // 1) Definições destacadas no texto: “Pessoa” é ...
  for (const { chunk } of hits) {
    for (const paragraph of chunk.content.split('\n\n')) {
      const m = paragraph.match(/^(?:Assim, )?“([^”]{3,40})”(?:, em sentido [^,]+,)? é (.+?\.)(?=\s|$)/);
      if (m) add(m[1], m[2], chunk);
    }
  }
  // A keyword pode ter ficado no chunk anterior ao da definição, por isso junta-se todas
  const known = new Set(hits.flatMap((h) => h.chunk.keywords));
  // 2) Blocos de conceito ("Termo: definição"), pela ordem das secções já alternada
  for (const { chunk } of hits) {
    for (const paragraph of chunk.content.split('\n\n')) {
      const term = [...known].find((k) => paragraph.startsWith(`${k}:`));
      if (term) add(term, paragraph.slice(term.length + 1), chunk);
    }
  }
  return [...found.values()];
}

// Alterna entre secções para a lista e o quiz não ficarem presos à primeira
function balanceDefinitions(defs: Definition[]): Definition[] {
  const groups = new Map<string, Definition[]>();
  for (const d of defs) {
    const key = sectionKey(d.chunk);
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  const out: Definition[] = [];
  for (let i = 0; out.length < defs.length; i += 1) {
    for (const g of groups.values()) if (g[i]) out.push(g[i]);
  }
  return out;
}

// Baralhar determinístico: a mesma pergunta sai sempre igual
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

// Esconde o próprio termo dentro da definição, para não denunciar a resposta
function maskTerm(definition: string, term: string): string {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return definition.replace(new RegExp(`(?<![\\p{L}])${escaped}(?![\\p{L}])`, 'giu'), '_____');
}

function shorten(text: string, max = 220): string {
  const first = text.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú])/)[0];
  return first.length <= max ? first : `${first.slice(0, first.lastIndexOf(' ', max))}…`;
}

// Dois conceitos demasiado próximos dariam duas opções defensáveis
function tooClose(a: Definition, b: Definition): boolean {
  const x = normalizeText(a.term);
  const y = normalizeText(b.term);
  return x.includes(y) || y.includes(x) || sentenceOverlap(a.definition, b.definition) >= 0.6;
}

function buildMultipleChoice(defs: Definition[], max = 5): QuizQuestion[] {
  const questions: QuizQuestion[] = [];

  for (const item of defs) {
    if (questions.length >= max) break;
    const seed = `${item.chunk.id}:${item.term}`;
    const others = defs
      .filter((d) => d !== item && !tooClose(d, item))
      // primeiro os distratores de outras secções
      .sort(
        (a, b) =>
          Number(sectionKey(a.chunk) === sectionKey(item.chunk)) -
            Number(sectionKey(b.chunk) === sectionKey(item.chunk)) || hash(seed + a.term) - hash(seed + b.term)
      );
    const distractors: Definition[] = [];
    for (const d of others) {
      if (distractors.length < 3 && !distractors.some((x) => tooClose(x, d))) distractors.push(d);
    }
    if (distractors.length < 2) continue;

    // Alterna o formato: escolher a definição / escolher o conceito
    const askDefinition = questions.length % 2 === 0;
    const label = (d: Definition) => (askDefinition ? shorten(maskTerm(d.definition, d.term)) : d.term);
    const id = `q${questions.length + 1}-${item.chunk.id}`;
    const options = [item, ...distractors]
      .map((d) => ({ d, order: hash(`${seed}|${d.term}`) }))
      .sort((a, b) => a.order - b.order)
      .map(({ d }, i) => ({ id: `${id}-o${i + 1}`, label: label(d), correct: d === item }));

    questions.push({
      id,
      prompt: askDefinition
        ? `Qual é a definição de «${item.term}»?`
        : `Que conceito corresponde a esta definição: «${shorten(maskTerm(item.definition, item.term))}»`,
      options: options.map(({ id: optionId, label: text }) => ({ id: optionId, label: text })),
      correctOptionId: options.find((o) => o.correct)!.id,
      feedback: `${item.term}: ${item.definition} (Fonte: TP ${item.chunk.subthemeCode}, ${item.chunk.pageOrSection}.)`,
      citationId: item.chunk.id,
    });
  }

  return questions;
}

function quizAsText(questions: QuizQuestion[]): string {
  return [
    '### Quiz de revisão',
    ...questions.map(
      (q, i) => `${i + 1}. ${q.prompt}\n${q.options.map((o, j) => `   ${'abcd'[j]}) ${o.label}`).join('\n')}`
    ),
  ].join('\n\n');
}

export async function generateGroundedTutorReply(params: {
  prompt: string;
  blockFilter: BlockFilter;
  subthemeCode?: SubthemeCode | 'ALL';
  action?: QuickActionType;
  scope?: Scope;
}): Promise<TutorResponse> {
  const { prompt, blockFilter, subthemeCode = 'ALL', action, scope } = params;

  const filter: BlockFilter = scope ? 'ALL' : blockFilter;
  const inScope = (chunk: BlockChunk): boolean =>
    !scope
      ? true
      : scope.kind === 'area'
        ? areaOf(chunk) === scope.area
        : Boolean(chunk.moduleMapping?.includes(scope.module));

  const candidates = action
    ? (await getChunksByFilter(filter, subthemeCode))
        // com filter 'ALL' o getChunksByFilter ignora o subtema, por isso filtra-se aqui
        .filter((c) => subthemeCode === 'ALL' || c.subthemeCode === subthemeCode)
        .map((c) => ({ chunk: c, score: 0, citationLabel: formatCitation(c) }))
    : await searchKnowledgeBase(prompt, filter, { limit: 200, subthemeCode, where: inScope });

  const scopedHits = candidates.filter(({ chunk }) => inScope(chunk));

  // No modo livre (ALL), prioriza o subtema dominante para não misturar definições de outros blocos
  const topSubtheme = scopedHits[0]?.chunk.subthemeCode;
  const coherentHits =
    filter === 'ALL' && subthemeCode === 'ALL' && topSubtheme
      ? scopedHits.filter((h) => h.chunk.subthemeCode === topSubtheme)
      : scopedHits;

  let pool = coherentHits.length ? coherentHits : scopedHits;

  // Recuperação: se houver chunks essenciais usa só esses; caso contrário, o TP/bloco inteiro
  const hasEssential = pool.some((h) => h.chunk.isRecoveryEssential);
  if (action === 'recovery' && hasEssential) pool = pool.filter((h) => h.chunk.isRecoveryEssential);
  if (action) pool = spreadAcrossSections(pool);

  const hitsForSynthesis = pool.slice(0, 8);
  // A recuperação cobre o TP todo; o resto cita só o que entrou na síntese
  const hitsForCitations = uniqueBySection(action === 'recovery' ? pool : hitsForSynthesis, 4);

  // Conceitos e quiz citam as secções de onde saíram as definições
  const definitions =
    action === 'concepts' || action === 'quiz' ? balanceDefinitions(extractDefinitions(pool)) : [];
  const quiz = action === 'quiz' ? buildMultipleChoice(definitions) : [];
  const usedIds = new Set(
    action === 'quiz' ? quiz.map((q) => q.citationId) : definitions.slice(0, 12).map((d) => d.chunk.id)
  );
  const cited = uniqueBySection(pool.filter((h) => usedIds.has(h.chunk.id)), 4);

  const citations: ChatCitation[] = (cited.length ? cited : hitsForCitations).map((h) => ({
    id: h.chunk.id,
    label: h.citationLabel,
    subthemeCode: h.chunk.subthemeCode,
    subthemeTitle: h.chunk.subthemeTitle,
    sourceTitle: h.chunk.sourceTitle,
    pageOrSection: h.chunk.pageOrSection,
    excerpt: h.chunk.content,
    criteria: h.chunk.assessmentCriteria,
    area: areaOf(h.chunk),
    descriptors: h.chunk.competencyDescriptors,
  }));

  if (hitsForSynthesis.length === 0) {
    return {
      text:
        'O conteúdo solicitado não se encontra associado às fontes da disciplina de Área de Integração carregadas neste assistente, pelo que não é possível facultar uma resposta fundamentada. Reformula a questão com termos do programa ou seleciona outro tema-problema.',
      citations: [],
      engineLabel: 'RAG Local (Fallback)',
    };
  }

  const primaryDataset = filter !== 'ALL' ? await loadBlockDataset(filter, subthemeCode) : null;
  const wantsBullets =
    action === 'recovery' ||
    action === 'quiz' ||
    action === 'concepts' ||
    LIST_REQUEST_RE.test(prompt);

  if (action === 'recovery') {
    const guide = primaryDataset?.recoveryGuide;
    if (!guide || !hasEssential) {
      return { text: buildRecoveryGuide(pool, primaryDataset).join('\n'), citations, engineLabel: 'RAG Local (Fallback)' };
    }
    const lines: string[] = [
      `### Guião de Recuperação — ${primaryDataset.blockId} (${primaryDataset.label})`,
      guide.overview,
      '**Critérios mínimos:**',
      ...(guide.minimumCriteria ?? []).map((c) => `- ${c}`),
      '**Evidências exigidas:**',
      ...(guide.requiredEvidences ?? []).map((e) => `- ${e}`),
    ];
    return { text: lines.join('\n'), citations, engineLabel: 'RAG Local (Fallback)' };
  }

  if (action === 'quiz') {
    if (quiz.length) {
      // o citationId aponta para o chip da mesma secção
      const linked = quiz.map((q) => {
        const source = pool.find((h) => h.chunk.id === q.citationId);
        const chip = source && cited.find((c) => sectionKey(c.chunk) === sectionKey(source.chunk));
        return { ...q, citationId: chip?.chunk.id };
      });
      return { text: quizAsText(linked), quiz: linked, citations, engineLabel: 'RAG Local (Fallback)' };
    }
    // Sem definições suficientes para escolha múltipla: perguntas abertas
    const lines = buildQuiz(groupBySection(pool));
    return { text: lines.join('\n'), citations, engineLabel: 'RAG Local (Fallback)' };
  }

  if (action === 'concepts') {
    const lines = definitions.slice(0, 12).map((d) => `- **${d.term}:** ${d.definition}`);
    const text = lines.length
      ? lines.join('\n')
      : 'Este tema ainda não tem definições de conceitos identificadas nas fontes carregadas.';
    return { text, citations, engineLabel: 'RAG Local (Fallback)' };
  }

  const first = hitsForSynthesis[0];
  const queryTerms = 'queryTerms' in first ? (first.queryTerms as QueryTerm[]) : [];
  const sentences = selectRelevantSentences(hitsForSynthesis, prompt, 7, 1300, queryTerms);

  if (wantsBullets) {
    const lines = sentences.map((s) => `- ${finalizeProse(stripLeadingConnector(s))}`);
    const criteria = hitsForSynthesis.find((h) => h.chunk.assessmentCriteria)?.chunk.assessmentCriteria;
    if (criteria) lines.push(`- Critério de avaliação: ${criteria}`);
    return { text: lines.join('\n'), citations, engineLabel: 'RAG Local (Fallback)' };
  }

  const paragraphs = buildNarrativeParagraphs(sentences, prompt);
  const criteria = hitsForSynthesis.find((h) => h.chunk.assessmentCriteria)?.chunk.assessmentCriteria;
  if (criteria) paragraphs.push(`Critério de avaliação associado: ${criteria}`);

  return {
    text: finalizeProse(paragraphs.join('\n\n')),
    citations,
    engineLabel: 'RAG Local (Fallback)',
  };
}
