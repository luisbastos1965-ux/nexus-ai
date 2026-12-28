'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Newsreader, Archivo } from 'next/font/google';
import { ArrowDown, ArrowUp, Menu, Pencil, Sparkles, Square } from 'lucide-react';
import Sidebar from '@/components/layout/Sidebar';
import TopicPicker from '@/components/chat/TopicPicker';
import SourceModal from '@/components/chat/SourceModal';
import Sources from '@/components/chat/Sources';
import Welcome from '@/components/chat/Welcome';
import { Thinking, Typewriter } from '@/components/chat/Thinking';
import MessageActions from '@/components/chat/MessageActions';
import QuizCards from '@/components/QuizCards';
import { loadProgramManifest } from '@/lib/rag';
import { loadSessions, saveSessions, type ChatCitation, type ChatMessage, type ChatSession } from '@/lib/storage';
import { generateGroundedTutorReply, QUICK_ACTIONS, hasWebGPU, isWebLLMReady, loadWebLLM, type QuickActionType } from '@/lib/llm';
import { areaOf, type ProgramManifest } from '@/lib/types';

const display = Newsreader({ subsets: ['latin'], variable: '--font-display' });
const ui = Archivo({ subsets: ['latin'], variable: '--font-ui' });

const fresh = (): ChatSession => ({
  id: crypto.randomUUID(), title: 'Nova sessão', blockFilter: 'ALL',
  subthemeFilter: 'ALL', pinned: false, updatedAt: Date.now(), messages: [],
});

// Tema guardado em 'nexus_theme'; a variável serve de recurso se não houver armazenamento
let themeDark: boolean | null = null;
const themeListeners = new Set<() => void>();
const subscribeTheme = (listener: () => void) => {
  themeListeners.add(listener);
  return () => { themeListeners.delete(listener); };
};
const readTheme = () => {
  if (themeDark === null) {
    try { themeDark = localStorage.getItem('nexus_theme') === 'dark'; } catch { themeDark = false; }
  }
  return themeDark;
};
const writeTheme = (value: boolean) => {
  themeDark = value;
  try { localStorage.setItem('nexus_theme', value ? 'dark' : 'light'); } catch {}
  themeListeners.forEach((listener) => listener());
};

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
  const [busy, setBusy] = useState('');  // id da sessão à espera de resposta
  const [typing, setTyping] = useState(''); // id da resposta a ser escrita
  const [collapsed, setCollapsed] = useState(true);
  const [drawer, setDrawer] = useState(false);
  const [picking, setPicking] = useState(false);
  const [tools, setTools] = useState(false);
  const dark = useSyncExternalStore(subscribeTheme, readTheme, () => false);
  const [source, setSource] = useState<ChatCitation | null>(null);
  const [scrolledUp, setScrolledUp] = useState(false);
  const [intro, setIntro] = useState(false); // animação de entrada a correr
  const [askAI, setAskAI] = useState(false);
  const [engine, setEngine] = useState('');  // estado do carregamento do WebLLM
  const inputRef = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void loadProgramManifest().then(setManifest);
    // Depois da hidratação, fora do corpo síncrono do efeito
    queueMicrotask(() => {
      const saved = loadSessions();
      setSessions(saved); setActiveId(saved[0]?.id ?? ''); setReady(true);
    });
  }, []);
  useEffect(() => { if (ready) saveSessions(sessions); }, [sessions, ready]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setAskAI(false); setDrawer(false); setTools(false); } };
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
    const add = (m: Omit<ChatMessage, 'id' | 'createdAt'>, msgId: string = crypto.randomUUID()) => patch(id, (s) => ({
      title: s.messages.length ? s.title : content.slice(0, 42), updatedAt: Date.now(),
      messages: [...s.messages, { ...m, id: msgId, createdAt: Date.now() }],
    }));
    add({ role: 'user', content }); setInput(''); setBusy(id);
    try {
      const r = await generateGroundedTutorReply({ prompt: content, blockFilter, subthemeCode: subthemeFilter, action, history: session.messages });
      // Quanto maior a resposta, mais tempo o Nexus "pensa" (entre 0,6 e 3,5 s).
      const size = r.quiz?.length ? r.quiz.length * 250 : r.text.length;
      await new Promise((done) => setTimeout(done, Math.min(3500, 600 + size * 1.5)));
      const replyId = crypto.randomUUID();
      if (!r.quiz?.length) setTyping(replyId);
      add({ role: 'assistant', content: r.engineLabel === 'WebLLM' ? `${r.text}\n\nParafraseado por WebLLM: confirma nas fontes.` : r.text, citations: r.citations, quiz: r.quiz }, replyId);
    } catch {
      add({ role: 'assistant', content: 'Não foi possível ler as fontes. Tenta enviar de novo.' });
    } finally { setBusy(''); }
  }

  async function activate() {
    if (!hasWebGPU()) { setEngine('Sem WebGPU neste dispositivo'); return; }
    setEngine('A carregar 0%');
    const error = await loadWebLLM((n) => setEngine(`A carregar ${n}%`));
    setEngine(error ? `Falhou o carregamento: ${error}` : '');
  }

  if (!ready) return null;
  const lastQuestion = active?.messages.filter((m) => m.role === 'user').pop()?.id;
  // Há uma resposta desta sessão a ser escrita: o botão de enviar passa a "parar"
  const writing = !!typing && !!active?.messages.some((m) => m.id === typing);
  const stop = writing && !input.trim();
  // Sem TP escolhido é modo livre: pesquisa em todas as fontes.
  const tp = active?.subthemeFilter ?? 'ALL';
  const free = tp === 'ALL';
  const accent = free ? 'var(--SOCIEDADE)' : `var(--${areaOf({ subthemeCode: tp })})`;
  const side = {
    sessions, activeId,
    onAI: () => { setDrawer(false); setAskAI(true); },
    aiLabel: isWebLLMReady() ? 'IA ativa' : engine.startsWith('A carregar') ? engine : 'Ativar IA',
    onHome: () => { setActiveId(''); setInput(''); setDrawer(false); },
    onToggle: () => setCollapsed((c) => !c),
    onNew: () => { setDrawer(false); setPicking(true); },
    dark,
    onTheme: () => writeTheme(!dark),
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
        <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto px-3 py-4" aria-live="polite"
          onScroll={(e) => { const el = e.currentTarget; setScrolledUp(el.scrollHeight - el.scrollTop - el.clientHeight > 120); }}>
          {!active?.messages.length ? (
            <Welcome onIntro={setIntro} />
          ) : (
            <div className="mx-auto max-w-3xl space-y-2">
              {active.messages.map((m) => (
                <article key={m.id} className={`whitespace-pre-line rounded-2xl px-4 py-3 text-sm leading-relaxed ${m.role === 'user' ? 'ml-auto w-fit max-w-[85%] bg-[var(--ink)] text-[var(--sheet)]' : 'sheet'}`}>
                  {m.quiz?.length ? (
                    <QuizCards messageId={m.id} questions={m.quiz} />
                  ) : m.id === typing ? (
                    <Typewriter text={m.content} render={rich} onDone={() => setTyping('')}
                      onTick={() => {
                        // só acompanha se o aluno não tiver subido na conversa
                        if ((end.current?.getBoundingClientRect().top ?? 0) < window.innerHeight + 80) end.current?.scrollIntoView({ block: 'end' });
                      }} />
                  ) : (
                    rich(m.content)
                  )}
                  {m.id !== typing && !!m.citations?.length && <Sources citations={m.citations} onOpen={setSource} />}
                  {m.role === 'assistant' && m.id !== typing && (
                    <MessageActions message={m} isLast={m.id === active.messages[active.messages.length - 1].id}
                      busy={!!busy} onSend={(t) => void send(t)} />
                  )}
                  {m.id === lastQuestion && (
                    <button type="button" className="ml-2 inline-flex align-middle opacity-60 hover:opacity-100" aria-label="Editar pergunta" title="Editar pergunta"
                      onClick={() => { setInput(m.content); inputRef.current?.focus(); }}>
                      <Pencil size={13} />
                    </button>
                  )}
                </article>
              ))}
              {busy === activeId && <Thinking />}
              <div ref={end} />
            </div>
          )}
        </div>
        {/* invisível mas a ocupar o lugar, para a frase não saltar quando a barra aparece */}
        <div className={`safe-bottom relative shrink-0 px-3 pt-1 transition-[opacity,translate,visibility] duration-700 ease-out ${intro ? 'invisible translate-y-4 opacity-0' : 'visible opacity-100'}`}>
          {scrolledUp && !!active?.messages.length && (
            <button type="button" className="sheet absolute -top-11 left-1/2 z-10 grid h-9 w-9 -translate-x-1/2 place-items-center rounded-full shadow-lg"
              aria-label="Descer ao fim" title="Descer ao fim" onClick={() => { end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); setScrolledUp(false); }}>
              <ArrowDown size={18} />
            </button>
          )}
          <form className="relative mx-auto flex max-w-3xl items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--sheet)] p-1.5 shadow-lg focus-within:border-[var(--ink)]"
            onSubmit={(e) => { e.preventDefault(); void send(input); }}>
            {tools && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setTools(false)} />
                <div className="absolute bottom-full left-0 z-20 mb-2 w-72 max-w-full rounded-2xl border border-[var(--line)] bg-[var(--sheet)] p-1 shadow-xl" role="group" aria-label="Funções">
                  {QUICK_ACTIONS.map(({ action, label, description, requiresBlock }) => (
                    <button key={action} type="button" disabled={!!busy || (requiresBlock && free)}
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
            <input ref={inputRef} className="min-w-0 flex-1 bg-transparent px-1 text-base" style={{ outline: 'none' }} value={input}
              onChange={(e) => setInput(e.target.value)} aria-label="Pergunta" placeholder="Escreve a tua pergunta" />
            <button type={stop ? 'button' : 'submit'} className="grid h-10 w-10 shrink-0 place-items-center rounded-full disabled:opacity-40"
              style={{ background: accent, color: 'var(--sheet)' }} disabled={!stop && (!!busy || !input.trim())}
              aria-label={stop ? 'Mostrar a resposta toda' : 'Enviar'} title={stop ? 'Mostrar a resposta toda' : 'Enviar'}
              // o clique em "parar" não pode acabar por submeter o formulário
              onClick={stop ? (e) => { e.preventDefault(); setTyping(''); } : undefined}>
              {stop ? <Square size={16} fill="currentColor" /> : <ArrowUp size={20} />}
            </button>
          </form>
        </div>
      </main>
      {askAI && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="ai-title">
          <div className="sheet w-full max-w-sm space-y-3 rounded-2xl p-5 text-sm">
            <h2 id="ai-title" className="text-lg">{isWebLLMReady() ? 'A IA está ativa' : 'Melhorar as respostas com IA?'}</h2>
            {!isWebLLMReady() && (
              <p>As respostas podem ficar mais naturais, mas é preciso descarregar um modelo grande (cerca de 1 GB ou mais) para este dispositivo. Usa Wi-Fi. <strong className="mt-2 block text-base">Sem ele, o Nexus continua a funcionar.</strong></p>
            )}
            {engine && <p role="status">{engine}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="rounded-lg px-3 py-2" onClick={() => setAskAI(false)}>{isWebLLMReady() || engine.startsWith('A carregar') ? 'Fechar' : 'Agora não'}</button>
              {!isWebLLMReady() && (
                <button type="button" className="rounded-lg bg-[var(--ink)] px-3 py-2 text-[var(--sheet)] disabled:opacity-40" disabled={engine.startsWith('A carregar')} onClick={() => void activate()}>Descarregar e ativar</button>
              )}
            </div>
          </div>
        </div>
      )}
      {picking && <TopicPicker manifest={manifest} onPick={startSession} onClose={() => setPicking(false)} />}
      {source && <SourceModal key={source.id} citation={source} onClose={() => setSource(null)} />}
    </div>
  );
}