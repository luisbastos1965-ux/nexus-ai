'use client';

import { useMemo, useSyncExternalStore } from 'react';
import type { QuizQuestion } from '@/lib/types';

type Answers = Record<string, string>; // questionId -> optionId

const storageKey = (messageId: string) => `nexus-quiz:${messageId}`;

// Respostas em memória (recurso sem armazenamento) e quem as está a observar
const memory = new Map<string, string>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const read = (key: string) => {
  const cached = memory.get(key);
  if (cached !== undefined) return cached;
  try { return localStorage.getItem(key) ?? '{}'; } catch { return '{}'; }
};

export default function QuizCards({ messageId, questions }: { messageId: string; questions: QuizQuestion[] }) {
  const key = storageKey(messageId);
  const raw = useSyncExternalStore(subscribe, () => read(key), () => '{}');
  const answers = useMemo<Answers>(() => {
    try { return (JSON.parse(raw) as Answers | null) ?? {}; } catch { return {}; }
  }, [raw]);

  const save = (next: Answers) => {
    const value = JSON.stringify(next);
    memory.set(key, value);
    try {
      localStorage.setItem(key, value);
    } catch {
      // sem armazenamento: as respostas ficam só em memória
    }
    listeners.forEach((listener) => listener());
  };

  const answered = questions.filter((q) => answers[q.id]).length;
  const score = questions.filter((q) => answers[q.id] === q.correctOptionId).length;

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {questions.map((q, index) => {
        const chosen = answers[q.id];
        const correct = q.options.find((o) => o.id === q.correctOptionId);
        return (
          <section key={q.id} style={{ border: '1px solid rgba(128,128,128,.35)', borderRadius: 12, padding: 12 }}>
            <p id={`${messageId}-${q.id}`} style={{ fontWeight: 600, margin: '0 0 8px' }}>
              {index + 1}. {q.prompt}
            </p>
            <div role="radiogroup" aria-labelledby={`${messageId}-${q.id}`} style={{ display: 'grid', gap: 6 }}>
              {q.options.map((option) => {
                const selected = chosen === option.id;
                const isRight = Boolean(chosen) && option.id === q.correctOptionId;
                const isWrong = selected && option.id !== q.correctOptionId;
                const color = isRight ? '#16a34a' : isWrong ? '#dc2626' : 'rgba(128,128,128,.35)';
                return (
                  <button
                    key={option.id}
                    type="button" // não submete o formulário do chat
                    role="radio"
                    aria-checked={selected}
                    disabled={Boolean(chosen)}
                    onClick={() => save({ ...answers, [q.id]: option.id })}
                    style={{
                      display: 'flex',
                      gap: 8,
                      textAlign: 'left',
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: `2px solid ${color}`,
                      background: 'transparent',
                      color: 'inherit',
                      cursor: chosen ? 'default' : 'pointer',
                    }}
                  >
                    <span aria-hidden>{selected ? '◉' : '○'}</span>
                    <span>
                      {option.label}
                      {isRight ? ' ✓' : isWrong ? ' ✗' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
            {chosen && (
              <div role="status" style={{ marginTop: 8 }}>
                <strong>
                  {chosen === q.correctOptionId ? 'Nexus: Acertaste!' : `Nexus: Não é essa. A opção certa é «${correct?.label.replace(/\.$/, '')}».`}
                </strong>
                <p style={{ margin: '4px 0 0' }}>{q.feedback}</p>
              </div>
            )}
          </section>
        );
      })}
      <p style={{ margin: 0 }}>
        <strong>
          Acertos: {score}/{questions.length}
        </strong>{' '}
        ({answered} respondidas){' '}
        {answered > 0 && (
          <button type="button" onClick={() => save({})} style={{ textDecoration: 'underline' }}>
            Repetir quiz
          </button>
        )}
      </p>
    </div>
  );
}