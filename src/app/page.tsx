'use client';
import { useEffect, useRef, useState } from 'react';
import { Newsreader, Archivo } from 'next/font/google';
import { ArrowUp, Menu, Sparkles } from 'lucide-react';
import Sidebar from '@/components/layout/Sidebar';
import TopicPicker from '@/components/chat/TopicPicker';
import SourceModal from '@/components/chat/SourceModal';
import QuizCards from '@/components/QuizCards';
import { loadProgramManifest } from '@/lib/rag';
import { loadSessions, saveSessions, type ChatCitation, type ChatMessage, type ChatSession } from '@/lib/storage';
import { generateGroundedTutorReply, QUICK_ACTIONS, type QuickActionType } from '@/lib/llm';
import { areaOf, type ProgramManifest } from '@/lib/types';

const display = Newsreader({ subsets: ['latin'], variable: '--font-display' });
const ui = Archivo({ subsets: ['latin'], variable: '--font-ui' });

const fresh = (): ChatSession => ({
  id: crypto.randomUUID(), title: 'Nova sessão', blockFilter: 'ALL',
  subthemeFilter: 'ALL', pinned: false, updatedAt: Date.now(), messages: [],
});

// Mostra o **negrito** das respostas e retira os marcadores de título.
const rich = (text: string) =>
  text.replace(/^### /gm, '').split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part);

export default function HomePage() {
  const [manifest, setManifest] = useState<ProgramManifest | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeId, setActiveId] = useState(''); // '' = página inicial
  const [ready, setReady] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [collapsed, setCollapsed] = useState(true);
  const [drawer, setDrawer] = useState(false);
  const [picking, setPicking] = useState(false);
  const [tools, setTools] = useState(false);
  const [dark, setDark] = useState(false);
  const [source, setSource] = useState<ChatCitation | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void loadProgramManifest().then(setManifest);
    const saved = loadSessions();
    setSessions(saved); setActiveId(saved[0]?.id ?? ''); setReady(true);
    try { setDark(localStorage.getItem('nexus_theme') === 'dark'); } catch {}
  }, []);
  useEffect(() => { if (ready) saveSessions(sessions); }, [sessions, ready]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setDrawer(false); setTools(false); } };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);

  const active = sessions.find((s) => s.id === activeId);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [active?.messages.length, activeId]);

  const patch = (id: string, f: (s: ChatSession) => Partial<ChatSession>) =>
    setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, ...f(s) } : s)));

  async function send(text: string, action?: QuickActionType) {
    const content = text.trim();
    if (busy || !content) return;
    // Escrever na página inicial abre uma sessão em modo livre.
    const session = active ?? fresh();
    if (!active) { setSessions((prev) => [session, ...prev]); setActiveId(session.id); }
    const { id, subthemeFilter } = session;
    const blockFilter = (subthemeFilter === 'ALL' ? 'ALL' : `T${subthemeFilter[0]}`) as ChatSession['blockFilter'];
    const add = (m: Omit<ChatMessage, 'id' | 'createdAt'>) => patch(id, (s) => ({
      title: s.messages.length ? s.title : content.slice(0, 42), updatedAt: Date.now(),
      messages: [...s.messages, { ...m, id: crypto.randomUUID(), createdAt: Date.now() }],
    }));
    add({ role: 'user', content }); setInput(''); setBusy(true);
    try {
      const r = await generateGroundedTutorReply({ prompt: content, blockFilter, subthemeCode: subthemeFilter, action });
      add({ role: 'assistant', content: r.text, citations: r.citations, quiz: r.quiz });
    } catch {
      add({ role: 'assistant', content: 'Não foi possível ler as fontes. Tenta enviar de novo.' });
    } finally { setBusy(false); }
  }

  if (!ready) return null;
  // Sem TP escolhido é modo livre: pesquisa em todas as fontes.
  const tp = active?.subthemeFilter ?? 'ALL';
  const free = tp === 'ALL';
  const accent = free ? 'var(--SOCIEDADE)' : `var(--${areaOf({ subthemeCode: tp })})`;
  const side = {
    sessions, activeId,
    onHome: () => { setActiveId(''); setInput(''); setDrawer(false); },
    onToggle: () => setCollapsed((c) => !c),
    onNew: () => { setDrawer(false); setPicking(true); },
    dark,
    onTheme: () => { setDark(!dark); try { localStorage.setItem('nexus_theme', dark ? 'light' : 'dark'); } catch {} },
    onSelect: (id: string) => { setActiveId(id); setDrawer(false); },
    onPin: (id: string) => patch(id, (s) => ({ pinned: !s.pinned })),
    onRename: (id: string, title: string) => patch(id, () => ({ title })),
    onDelete: (id: string) => {
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (id === activeId) setActiveId('');
    },
  };

  function startSession(value: ChatSession['subthemeFilter']) {
    // Reaproveita a sessão que ainda está por usar.
    const unused = sessions.find((s) => !s.messages.length);
    const next: ChatSession = {
      ...(unused ?? fresh()), subthemeFilter: value, scope: undefined, updatedAt: Date.now(),
      blockFilter: (value === 'ALL' ? 'ALL' : `T${value[0]}`) as ChatSession['blockFilter'],
    };
    setSessions((prev) => [next, ...prev.filter((s) => s.id !== next.id)]);
    setActiveId(next.id); setInput(''); setPicking(false);
  }

  return (
    <div className={`atlas ${display.variable} ${ui.variable} flex h-dvh w-full overflow-hidden safe-x`} data-theme={dark ? 'dark' : 'light'}>
      <aside className={`relative hidden shrink-0 overflow-hidden transition-[width] duration-300 ease-in-out md:block ${collapsed ? 'w-16' : 'w-72'}`}>
        {[false, true].map((rail) => (
          <div key={String(rail)} className={`absolute inset-y-0 left-0 transition-[opacity,visibility] duration-300 ${rail ? 'w-16' : 'w-72'} ${rail === collapsed ? 'visible opacity-100' : 'invisible opacity-0'}`}>
            <Sidebar {...side} collapsed={rail} />
          </div>
        ))}
      </aside>
      {drawer && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div className="w-72 max-w-[85vw]"><Sidebar {...side} collapsed={false} onClose={() => setDrawer(false)} /></div>
          <button className="flex-1 bg-black/50" aria-label="Fechar menu" onClick={() => setDrawer(false)} />
        </div>
      )}
      <main className="grid-paper flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="safe-top px-3 md:hidden">
          <button className="btn rounded-lg" onClick={() => setDrawer(true)} aria-label="Abrir menu"><Menu size={20} /></button>
        </div>
        <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto px-3 py-4" aria-live="polite">
          {!active?.messages.length ? (
            <h1 className="display grid h-full place-items-center text-center text-3xl">Pronto para pensar fora da caixa?</h1>
          ) : (
            <div className="mx-auto max-w-3xl space-y-2">
              {active.messages.map((m) => (
                <article key={m.id} className={`whitespace-pre-line rounded-2xl px-4 py-3 text-sm leading-relaxed ${m.role === 'user' ? 'ml-auto w-fit max-w-[85%] bg-[var(--ink)] text-[var(--sheet)]' : 'sheet'}`}>
                  {m.quiz?.length ? (
                    <QuizCards messageId={m.id} questions={m.quiz} />
                  ) : (
                    rich(m.content)
                  )}
                  {!!m.citations?.length && (
                    <div className="line mt-2 flex flex-wrap gap-1.5 border-t pt-2">
                      {m.citations.map((c) => (
                        <button key={c.id} className="btn rounded-lg text-left text-xs tabular-nums" style={{ borderLeft: `4px solid var(--${areaOf(c)})` }} onClick={() => setSource(c)}>
                          TP {c.subthemeCode}, {c.pageOrSection} {c.descriptors?.join(' ')}
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              ))}
              {busy && <p className="muted text-xs">A pesquisar nas fontes locais…</p>}
              <div ref={end} />
            </div>
          )}
        </div>
        <div className="safe-bottom shrink-0 px-3 pt-1">
          <form className="relative mx-auto flex max-w-3xl items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--sheet)] p-1.5 shadow-lg focus-within:border-[var(--ink)]"
            onSubmit={(e) => { e.preventDefault(); void send(input); }}>
            {tools && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setTools(false)} />
                <div className="absolute bottom-full left-0 z-20 mb-2 w-72 max-w-full rounded-2xl border border-[var(--line)] bg-[var(--sheet)] p-1 shadow-xl" role="group" aria-label="Funções">
                  {QUICK_ACTIONS.map(({ action, label, description, requiresBlock }) => (
                    <button key={action} type="button" disabled={busy || (requiresBlock && free)}
                      className="block w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-[var(--paper)] disabled:opacity-40"
                      onClick={() => { setTools(false); void send(free ? label : `${label} do TP ${tp}`, action); }}>
                      {label}
                      <span className="muted block text-xs">{requiresBlock && free ? 'Precisa de um tema-problema.' : description}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            <button type="button" className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-[var(--paper)]"
              onClick={() => setTools(!tools)} aria-label="Funções" aria-expanded={tools} title="Funções">
              <Sparkles size={18} />
            </button>
            <input className="min-w-0 flex-1 bg-transparent px-1 text-base" style={{ outline: 'none' }} value={input}
              onChange={(e) => setInput(e.target.value)} aria-label="Pergunta" placeholder="Escreve a tua pergunta" />
            <button className="grid h-10 w-10 shrink-0 place-items-center rounded-full disabled:opacity-40"
              style={{ background: accent, color: 'var(--sheet)' }} disabled={busy || !input.trim()} aria-label="Enviar">
              <ArrowUp size={20} />
            </button>
          </form>
        </div>
      </main>
      {picking && <TopicPicker manifest={manifest} onPick={startSession} onClose={() => setPicking(false)} />}
      {source && <SourceModal key={source.id} citation={source} onClose={() => setSource(null)} />}
    </div>
  );
}
