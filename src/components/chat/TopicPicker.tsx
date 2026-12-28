'use client';
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { getChunksByFilter } from '@/lib/rag';
import { AREAS, areaOf, type AreaCode, type ProgramManifest, type SubthemeCode } from '@/lib/types';

type Choice = SubthemeCode | 'ALL';
interface Props { manifest: ProgramManifest | null; onPick(tp: Choice): void; onClose(): void }

export default function TopicPicker({ manifest, onPick, onClose }: Props) {
  const [selected, setSelected] = useState<Choice>('ALL');
  const [hover, setHover] = useState<Choice | null>(null);
  const [filled, setFilled] = useState(new Set<string>());
  useEffect(() => {
    void getChunksByFilter('ALL').then((chunks) => setFilled(new Set(chunks.map((c) => c.subthemeCode))));
  }, []);

  const titles = new Map(manifest?.blocks.flatMap((b) => b.subthemes.map((t) => [t.code, t.title] as const)));
  const shown = hover ?? selected;
  const color = shown === 'ALL' ? 'var(--ink)' : `var(--${areaOf({ subthemeCode: shown })})`;

  return (
    <dialog ref={(el) => { if (el && !el.open) el.showModal(); }} onClose={onClose} aria-labelledby="picker-title"
      className="m-auto max-h-[96dvh] w-[min(46rem,94vw)] overflow-y-auto rounded-2xl p-4 md:p-6">
      <div className="flex items-center justify-between">
        <h2 id="picker-title" className="display text-2xl">Nova sessão</h2>
        <button className="rounded-lg p-2 hover:bg-[var(--paper)]" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-3 md:gap-5">
        {(Object.keys(AREAS) as AreaCode[]).map((area, a) => (
          <section key={area} style={{ ['--area' as string]: `var(--${area})` }}>
            <h3 className="display border-b-4 pb-1 text-base md:text-lg" style={{ borderColor: 'var(--area)' }}>{AREAS[area].label}</h3>
            {[1, 2, 3].map((n) => {
              const ut = a * 3 + n;
              return (
                <div key={ut} className="mt-1.5 grid grid-cols-[2.5rem_repeat(3,1fr)] items-center gap-1.5">
                  <span className="muted text-xs font-semibold">UT{ut}</span>
                  {[1, 2, 3].map((p) => {
                    const code = `${ut}.${p}` as SubthemeCode;
                    const on = selected === code;
                    return (
                      <button key={code} aria-pressed={on} aria-label={`TP ${code}: ${titles.get(code) ?? ''}`}
                        onClick={() => { setSelected(on ? 'ALL' : code); setHover(null); }} onDoubleClick={() => onPick(code)}
                        onMouseEnter={() => setHover(code)} onMouseLeave={() => setHover(null)}
                        className="h-9 rounded-lg border text-sm tabular-nums md:h-11"
                        style={{
                          borderColor: on || filled.has(code) ? 'var(--area)' : 'var(--line)',
                          background: on ? 'var(--area)' : filled.has(code) ? 'color-mix(in srgb, var(--area) 14%, transparent)' : 'transparent',
                          color: on ? 'var(--sheet)' : 'inherit',
                          fontWeight: filled.has(code) ? 700 : 400,
                        }}>
                        {code}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </section>
        ))}
      </div>

      <div className="mt-4 flex items-stretch gap-2">
        <div className="flex min-h-20 flex-1 flex-col justify-center rounded-xl border-l-8 px-4 py-2" aria-live="polite"
          style={{ borderColor: color, background: `color-mix(in srgb, ${color} 10%, transparent)` }}>
          {shown !== 'ALL' && <span className="text-xs font-bold tabular-nums" style={{ color }}>TP {shown}</span>}
          <span className="display text-lg leading-tight md:text-2xl">{shown === 'ALL' ? 'Modo livre' : titles.get(shown)}</span>
          {shown === 'ALL' && <span className="muted text-xs">Pesquisa em todas as fontes</span>}
        </div>
        <button className="rounded-xl px-4 font-semibold md:px-8" style={{ background: color, color: 'var(--sheet)' }}
          onClick={() => onPick(selected)}>Começar</button>
      </div>
    </dialog>
  );
}