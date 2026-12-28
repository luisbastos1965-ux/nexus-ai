import type { AreaCode, BlockFilter, Descriptor, QuizQuestion, Scope, SubthemeCode } from './types';

export interface ChatCitation {
  id: string;
  label: string;
  subthemeCode: SubthemeCode;
  subthemeTitle: string;
  sourceTitle: string;
  pageOrSection: string;
  excerpt: string;
  criteria?: string;
  area?: AreaCode;
  descriptors?: Descriptor[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  citations?: ChatCitation[];
  quiz?: QuizQuestion[];
}

export interface ChatSession {
  id: string;
  title: string;
  blockFilter: BlockFilter;
  subthemeFilter: SubthemeCode | 'ALL';
  scope?: Scope;
  pinned: boolean;
  updatedAt: number;
  messages: ChatMessage[];
}

const STORAGE_KEY = 'nexus_ai_sessions_v2';

export function loadSessions(): ChatSession[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ChatSession[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSessions(sessions: ChatSession[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch {
    // Ignora erros de quota
  }
}
