'use client';
import type { ChatCitation } from '@/lib/storage';
import { areaOf } from '@/lib/types';

export default function Sources({ citations, onOpen }: { citations: ChatCitation[]; onOpen(c: ChatCitation): void }) {
  const codes = [...new Set(citations.map((c) => c.subthemeCode))];
  return (
    <div className="line mt-3 space-y-2 whitespace-normal border-t pt-2">
      {codes.map((code) => (
        <section key={code}>
          <h3 className="muted text-xs font-semibold">Fontes do TP {code}</h3>
          <ol className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
            {citations.filter((c) => c.subthemeCode === code).map((c, i) => (
              <li key={c.id}>
                <button type="button" onClick={() => onOpen(c)}
                  className="flex h-full w-full items-center gap-2 rounded-xl border border-[var(--line)] p-2 text-left text-xs hover:bg-[var(--paper)]">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full font-semibold"
                    style={{ background: `var(--${areaOf(c)})`, color: 'var(--sheet)' }}>{i + 1}</span>
                  <span>{c.pageOrSection || c.subthemeTitle}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
