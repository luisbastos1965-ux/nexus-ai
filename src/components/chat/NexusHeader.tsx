'use client';
import { Menu, Moon, Sun } from 'lucide-react';
import { BLOCK_IDS } from '@/lib/rag';
import { AREAS, type AreaCode, type BlockFilter, type ModuleCode, type ProgramManifest, type Scope, type SubthemeCode } from '@/lib/types';

export interface Selection { blockFilter: BlockFilter; subthemeFilter: SubthemeCode | 'ALL'; scope?: Scope }
interface Props {
  value: Selection; manifest: ProgramManifest | null; lit: AreaCode[]; dark: boolean;
  onChange(v: Selection): void; onTheme(): void; onMenu(): void;
}
const POINTS: [AreaCode, number, number][] = [['PESSOA', 40, 8], ['SOCIEDADE', 8, 60], ['MUNDO', 72, 60]];
const all = { blockFilter: 'ALL' as const, subthemeFilter: 'ALL' as const };

export default function NexusHeader({ value, manifest, lit, dark, onChange, onTheme, onMenu }: Props) {
  const { scope, blockFilter, subthemeFilter } = value;
  const area = scope?.kind === 'area' ? scope.area : undefined;
  const block = manifest?.blocks.find((b) => b.blockId === blockFilter);
  const pickArea = (a: AreaCode) => onChange(area === a ? all : { ...all, scope: { kind: 'area', area: a } });
  return (
    <header className="sheet shrink-0 px-3 safe-top pb-2">
      <div className="flex items-center gap-3">
        <button className="md:hidden p-2" onClick={onMenu} aria-label="Abrir menu"><Menu size={20} /></button>
        {/* Triangulador: contorno = filtro ativo; preenchido = área citada na última resposta */}
        <svg viewBox="0 0 80 70" className="h-16 w-20 shrink-0" role="group" aria-label="Triangulador de áreas">
          <path d="M40 8L8 60H72Z" fill="none" stroke="var(--line)" />
          {POINTS.map(([a, x, y], i) => {
            const [b, bx, by] = POINTS[(i + 1) % 3];
            return lit.includes(a) && lit.includes(b) && <line key={a} x1={x} y1={y} x2={bx} y2={by} stroke="var(--ink)" strokeWidth="2" />;
          })}
          {POINTS.map(([a, x, y]) => (
            <circle key={a} cx={x} cy={y} r={area === a ? 8 : 6} role="button" tabIndex={0} aria-label={AREAS[a].label} aria-pressed={area === a}
              className="cursor-pointer" fill={lit.includes(a) ? `var(--${a})` : 'var(--sheet)'} stroke={`var(--${a})`} strokeWidth="3"
              onClick={() => pickArea(a)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && pickArea(a)} />
          ))}
        </svg>
        <div className="min-w-0 flex-1">
          <h1 className="display truncate text-xl leading-tight">{area ? AREAS[area].label : scope?.kind === 'module' ? `Módulo ${scope.module.slice(1)}` : block?.label ?? 'Área de Integração'}</h1>
          <p className="muted truncate text-xs">{area ? AREAS[area].uts : subthemeFilter !== 'ALL' ? `Tema-problema ${subthemeFilter}` : 'Pessoa, Sociedade, Mundo'}</p>
        </div>
        <button className="btn" onClick={onTheme} aria-label="Mudar tema">{dark ? <Sun size={16} /> : <Moon size={16} />}</button>
      </div>
      <div className="thin-scrollbar mt-2 flex gap-1 overflow-x-auto pb-1 text-xs tabular-nums">
        <button className="btn shrink-0" aria-pressed={!scope && blockFilter === 'ALL'} onClick={() => onChange(all)}>Todos</button>
        {(Object.keys(AREAS) as AreaCode[]).map((a) => (
          <button key={a} className="btn shrink-0" aria-pressed={area === a} onClick={() => pickArea(a)} style={{ borderBottom: `3px solid var(--${a})` }}>{AREAS[a].label}</button>
        ))}
        <select className="btn shrink-0" aria-label="Módulo" value={scope?.kind === 'module' ? scope.module : ''}
          onChange={(e) => onChange(e.target.value ? { ...all, scope: { kind: 'module', module: e.target.value as ModuleCode } } : all)}>
          <option value="">Módulo</option>
          {[1,2,3,4,5,6].map((n) => <option key={n} value={`M${n}`}>Módulo {n}</option>)}
        </select>
        <select className="btn shrink-0" aria-label="Unidade temática" value={scope || blockFilter === 'ALL' ? '' : blockFilter}
          onChange={(e) => onChange(e.target.value ? { blockFilter: e.target.value as BlockFilter, subthemeFilter: 'ALL' } : all)}>
          <option value="">Unidade temática</option>
          {BLOCK_IDS.map((id) => <option key={id} value={id}>UT{id.slice(1)}</option>)}
        </select>
        {block && !scope && (
          <select className="btn max-w-64 shrink-0" aria-label="Tema-problema" value={subthemeFilter}
            onChange={(e) => onChange({ blockFilter, subthemeFilter: e.target.value as SubthemeCode | 'ALL' })}>
            <option value="ALL">Todos os TP</option>
            {block.subthemes.map((s) => <option key={s.code} value={s.code}>TP {s.code}: {s.title}</option>)}
          </select>
        )}
      </div>
    </header>
  );
}
