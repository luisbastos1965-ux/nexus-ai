'use client';
import { useEffect, useRef } from 'react';
import type { ChatCitation } from '@/lib/storage';
import { AREAS, areaOf } from '@/lib/types';

const DESCRIPTORS = { A: 'Linguagens e textos', B: 'Informação e comunicação', C: 'Raciocínio e resolução de problemas',
  D: 'Pensamento crítico e pensamento criativo', E: 'Relacionamento interpessoal', F: 'Desenvolvimento pessoal e autonomia',
  G: 'Bem-estar, saúde e ambiente', H: 'Sensibilidade estética e artística', I: 'Saber científico, técnico e tecnológico',
  J: 'Consciência e domínio do corpo' };

export default function SourceModal({ citation: c, onClose }: { citation: ChatCitation; onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  const area = areaOf(c);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="src-title" style={{ ['--area' as string]: `var(--${area})` }}
      className="m-auto max-h-[85dvh] w-[min(36rem,92vw)] overflow-y-auto p-5">
      <p className="text-xs font-semibold" style={{ color: 'var(--area)' }}>{AREAS[area].label}, TP {c.subthemeCode}</p>
      <h2 id="src-title" className="display text-2xl">{c.subthemeTitle}</h2>
      <p className="muted text-xs">{c.sourceTitle}, {c.pageOrSection}</p>
      <blockquote className="display line my-4 border-y py-3 leading-relaxed">{c.excerpt}</blockquote>
      {c.criteria && <p className="text-sm"><strong>Critério de avaliação:</strong> {c.criteria}</p>}
      {!!c.descriptors?.length && (
        <ul className="mt-3 text-sm">{c.descriptors.map((d) => <li key={d}><strong>{d}</strong> {DESCRIPTORS[d]}</li>)}</ul>
      )}
      <form method="dialog" className="mt-4 text-right"><button className="btn">Fechar</button></form>
    </dialog>
  );
}