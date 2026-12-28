'use client';
import { useState } from 'react';
import { Menu, Moon, MoreHorizontal, Sun, PanelLeftClose, Pencil, Pin, Plus, Sparkles, Trash2, X } from 'lucide-react';
import type { ChatSession } from '@/lib/storage';

interface Props {
  sessions: ChatSession[]; activeId: string; collapsed: boolean;
  dark: boolean; onHome(): void; onTheme(): void; onToggle(): void; onClose?(): void; onNew(): void; onSelect(id: string): void;
  onAI(): void; aiLabel: string;
  onPin(id: string): void; onRename(id: string, title: string): void; onDelete(id: string): void;
}

export default function Sidebar(p: Props) {
  const [dialog, setDialog] = useState<{ kind: 'rename' | 'delete'; id: string; title: string } | null>(null);
  const [menu, setMenu] = useState<{ s: ChatSession; top: number; left: number } | null>(null);
  const sorted = [...p.sessions].sort((a, b) => +b.pinned - +a.pinned || b.updatedAt - a.updatedAt);
  const icon = 'grid h-9 w-9 shrink-0 place-items-center';
  return (
    <nav aria-label="Sessões" className="sheet flex h-full min-h-0 flex-col safe-top safe-bottom">
      <div className={`flex items-center gap-2 px-3 ${p.collapsed ? 'flex-col' : ''}`}>
        <button className={`${icon} rounded-lg hover:bg-[var(--paper)]`} onClick={p.onClose ?? p.onToggle} aria-label={p.onClose ? 'Fechar menu' : 'Alternar barra lateral'}>
          {p.onClose ? <X size={18} /> : p.collapsed ? <Menu size={18} /> : <PanelLeftClose size={18} />}
        </button>
        {!p.collapsed && <button className="display mr-auto rounded-lg px-1 text-xl" onClick={p.onHome} title="Página inicial">NEXUS</button>}
        <button className={`${icon} rounded-lg hover:bg-[var(--paper)]`} onClick={p.onNew} aria-label="Nova sessão" title="Nova sessão"><Plus size={18} /></button>
      </div>
      {!p.collapsed && (
        <ul className="thin-scrollbar mt-4 min-h-0 flex-1 space-y-1 overflow-y-auto px-2">
          {sorted.map((s) => (
            <li key={s.id} className={`group flex items-center rounded-lg pl-3 ${s.id === p.activeId ? 'bg-[var(--paper)] font-semibold' : 'hover:bg-[var(--paper)]'}`}>
              <button className="min-w-0 flex-1 truncate py-2.5 text-left text-sm" onClick={() => p.onSelect(s.id)}>
                <span className="flex items-center gap-1">
                  {s.pinned && <Pin size={12} fill="currentColor" className="shrink-0" aria-label="Afixada" />}
                  <span className="truncate">{s.title}</span>
                </span>
                <span className="muted block text-xs font-normal">{s.subthemeFilter === 'ALL' ? 'Modo livre' : `TP ${s.subthemeFilter}`}</span>
              </button>
              <button className={`${icon} rounded-lg md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100`}
                aria-label={`Opções de ${s.title}`} aria-haspopup="menu" aria-expanded={menu?.s.id === s.id}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setMenu({ s, top: Math.min(r.bottom + 4, window.innerHeight - 140), left: Math.max(8, r.right - 168) });
                }}>
                <MoreHorizontal size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="line mt-auto shrink-0 border-t px-2 pt-2">
        <button onClick={p.onAI} aria-label={p.aiLabel} title={p.aiLabel}
          className={`flex h-10 w-full items-center gap-3 rounded-lg text-sm hover:bg-[var(--paper)] ${p.collapsed ? 'justify-center' : 'px-3'}`}>
          <Sparkles size={18} />
          {!p.collapsed && p.aiLabel}
        </button>
        <button onClick={p.onTheme} aria-label={p.dark ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
          className={`flex h-10 w-full items-center gap-3 rounded-lg text-sm hover:bg-[var(--paper)] ${p.collapsed ? 'justify-center' : 'px-3'}`}>
          {p.dark ? <Sun size={18} /> : <Moon size={18} />}
          {!p.collapsed && (p.dark ? 'Modo claro' : 'Modo escuro')}
        </button>
      </div>
      {menu && (
        <div className="fixed inset-0 z-50" onClick={() => setMenu(null)}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(null); } }}>
          <div role="menu" className="sheet fixed rounded-xl p-1 text-sm shadow-lg" style={{ top: menu.top, left: menu.left, width: 168 }}>
            {([
              [Pin, menu.s.pinned ? 'Desafixar' : 'Fixar', () => p.onPin(menu.s.id)],
              [Pencil, 'Mudar nome', () => setDialog({ kind: 'rename', id: menu.s.id, title: menu.s.title })],
              [Trash2, 'Eliminar', () => setDialog({ kind: 'delete', id: menu.s.id, title: menu.s.title })],
            ] as const).map(([Icon, label, run], i) => (
              <button key={label} role="menuitem" autoFocus={i === 0} onClick={run}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-[var(--paper)]">
                <Icon size={15} /> {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {dialog && (
        <dialog ref={(el) => { if (el && !el.open) el.showModal(); }} onClose={() => setDialog(null)}
          onKeyDown={(e) => e.stopPropagation()} aria-labelledby="session-dialog"
          className="m-auto w-[min(24rem,90vw)] rounded-lg p-5 font-normal">
          <form onSubmit={(e) => {
            e.preventDefault();
            if (dialog.kind === 'delete') p.onDelete(dialog.id);
            else {
              const title = String(new FormData(e.currentTarget).get('title')).trim();
              if (title) p.onRename(dialog.id, title);
            }
            setDialog(null);
          }}>
            <h2 id="session-dialog" className="display text-xl">{dialog.kind === 'rename' ? 'Renomear sessão' : 'Eliminar sessão?'}</h2>
            {dialog.kind === 'rename'
              ? <input name="title" defaultValue={dialog.title} autoFocus required aria-label="Nome da sessão"
                  onFocus={(e) => e.currentTarget.select()} className="btn mt-3 w-full text-base" />
              : <p className="muted mt-2 break-words text-sm">“{dialog.title}” será eliminada. Não é possível recuperá-la.</p>}
            <div className="mt-5 flex justify-end gap-2 text-sm">
              <button type="button" className="btn rounded-lg" autoFocus={dialog.kind === 'delete'} onClick={() => setDialog(null)}>Cancelar</button>
              <button className="btn rounded-lg !border-[var(--ink)] !bg-[var(--ink)] !text-[var(--sheet)]">{dialog.kind === 'rename' ? 'Guardar' : 'Eliminar'}</button>
            </div>
          </form>
        </dialog>
      )}
    </nav>
  );
}