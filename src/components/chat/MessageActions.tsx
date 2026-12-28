'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Check, Copy, Languages, Plus, Share2, Square, Volume2, X } from 'lucide-react';
import { FOLLOW_UPS } from '@/lib/llm';
import type { ChatMessage } from '@/lib/storage';

const plain = (text: string) => text.replace(/\*\*|^### /gm, '');

// Texto preparado para ser ouvido: sem marcas, referências internas nem siglas
const spoken = (text: string) =>
  plain(text)
    .replace(/\[[^\]]*\]|[*_#`▍]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\bTP\b/g, 'tema-problema')
    .replace(/\bUT(\d)/g, 'unidade temática $1')
    .replace(/\s*[—–]\s*/g, ', ');

// A voz pt-PT mais natural que o dispositivo tiver
function bestVoice() {
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.replace('_', '-') === 'pt-PT');
  const score = (v: SpeechSynthesisVoice) =>
    /natural|neural/i.test(v.name) ? 3 : /premium|enhanced|melhorada/i.test(v.name) ? 2 : /google/i.test(v.name) ? 1 : 0;
  return voices.sort((a, b) => score(b) - score(a))[0];
}

const LANGUAGES = [
  ['en', 'English'], ['es', 'Español'], ['fr', 'Français'], ['it', 'Italiano'], ['de', 'Deutsch'],
  ['uk', 'Українська'], ['zh', '中文'], ['hi', 'हिन्दी'], ['bn', 'বাংলা'], ['ar', 'العربية'],
] as const;

// Tradutor integrado no browser (Chrome para computador): ainda não vem nos tipos do TypeScript
type BrowserTranslator = {
  create(options: { sourceLanguage: string; targetLanguage: string }): Promise<{ translate(text: string): Promise<string> }>;
};
const translatorApi = () => (window as unknown as { Translator?: BrowserTranslator }).Translator;

// Capacidades do browser: não mudam, e no servidor contam como indisponíveis
const noSubscribe = () => () => {};
const unsupported = () => false;
const hasSpeech = () => 'speechSynthesis' in window;
const hasShare = () => typeof navigator.share === 'function';
const hasTranslator = () => !!translatorApi();

function IconButton({ label, onClick, pressed, children }: {
  label: string;
  onClick: () => void;
  pressed?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={pressed} onClick={onClick}
      className={`grid h-8 w-8 place-items-center rounded-lg hover:bg-[var(--paper)] ${pressed ? '' : 'muted'}`}>
      {children}
    </button>
  );
}

type Props = {
  message: ChatMessage;
  isLast: boolean;
  busy: boolean;
  onSend: (text: string) => void;
};

export default function MessageActions({ message, isLast, busy, onSend }: Props) {
  const [copied, setCopied] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [open, setOpen] = useState(false); // barra de ferramentas do "+"
  const canSpeak = useSyncExternalStore(noSubscribe, hasSpeech, unsupported);
  const canShare = useSyncExternalStore(noSubscribe, hasShare, unsupported);
  const canTranslate = useSyncExternalStore(noSubscribe, hasTranslator, unsupported);
  const [langs, setLangs] = useState(false);
  const [translation, setTranslation] = useState<{ lang: string; text: string } | null>(null);
  const [status, setStatus] = useState('');
  const reading = useRef(false);
  const chipsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // pede já a lista de vozes: alguns browsers só a carregam depois do primeiro pedido
    if ('speechSynthesis' in window) window.speechSynthesis.getVoices();
    return () => {
      if (reading.current) window.speechSynthesis.cancel(); // mudou de sessão a meio da leitura
    };
  }, []);

  // Ao abrir o "+", a barra não fica escondida atrás da caixa de texto
  useEffect(() => {
    if (open) chipsRef.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);

  const stopped = () => {
    reading.current = false;
    setSpeaking(false);
  };

  function listen() {
    const synth = window.speechSynthesis;
    const wasSpeaking = speaking;
    synth.cancel();
    if (wasSpeaking) return stopped();
    // Frase a frase (pausas mais naturais); só corta onde há espaço, para não partir "6.1"
    const parts = spoken(message.content).split(/(?<=[.!?:;])\s+|\n+/).map((p) => p.trim()).filter(Boolean);
    const voice = bestVoice();
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part);
      u.lang = 'pt-PT';
      if (voice) u.voice = voice;
      u.rate = 0.95;
      if (i === parts.length - 1) u.onend = stopped;
      u.onerror = stopped;
      synth.speak(u);
    });
    reading.current = parts.length > 0;
    setSpeaking(parts.length > 0);
  }

  async function translate(lang: string) {
    setTranslation(null);
    setStatus('A traduzir… na primeira vez, o browser descarrega a língua.');
    try {
      const translator = await translatorApi()!.create({ sourceLanguage: 'pt', targetLanguage: lang });
      // linha a linha, para manter as listas e os parágrafos
      const lines: string[] = [];
      for (const line of plain(message.content).split('\n')) {
        lines.push(line.trim() ? await translator.translate(line) : '');
      }
      setTranslation({ lang, text: lines.join('\n') });
      setStatus('');
    } catch {
      setStatus('Não foi possível traduzir para esta língua neste dispositivo.');
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(plain(message.content));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {} // sem permissão ou fora de HTTPS
  }

  const chips = isLast && message.citations?.length && !message.quiz
    ? Object.entries(FOLLOW_UPS).filter(([key]) => key !== 'criteria' || message.citations?.some((c) => c.criteria))
    : [];

  return (
    <div className="mt-2 grid gap-2 whitespace-normal">
      <div className="flex items-center">
        {/* rodado 180° para o quadrado inteiro ficar em cima, à esquerda */}
        <IconButton label={copied ? 'Copiado' : 'Copiar'} onClick={() => void copy()}>
          {copied ? <Check size={16} /> : <Copy size={16} className="rotate-180" />}
        </IconButton>
        {canSpeak && (
          <IconButton label={speaking ? 'Parar leitura' : 'Ouvir'} onClick={() => listen()} pressed={speaking}>
            {speaking ? <Square size={14} /> : <Volume2 size={16} />}
          </IconButton>
        )}
        {canShare && (
          <IconButton label="Partilhar" onClick={() => void navigator.share({ text: plain(message.content) }).catch(() => {})}>
            <Share2 size={16} />
          </IconButton>
        )}
        {canTranslate && !message.quiz && (
          <IconButton label="Traduzir" onClick={() => { setLangs(!langs); setTranslation(null); setStatus(''); }} pressed={langs}>
            <Languages size={16} />
          </IconButton>
        )}
        {!!chips.length && (
          <IconButton label={open ? 'Fechar ferramentas' : 'Mais ferramentas'} onClick={() => setOpen(!open)} pressed={open}>
            <Plus size={18} className={`transition-transform ${open ? 'rotate-45' : ''}`} />
          </IconButton>
        )}
      </div>
      {langs && (
        <div className="rounded-2xl border border-[var(--line)] p-1">
          {/* uma só linha; em ecrãs estreitos desliza para o lado */}
          <div className="thin-scrollbar flex justify-between gap-0.5 overflow-x-auto" role="group" aria-label="Traduzir para">
            {LANGUAGES.map(([code, name]) => (
              <button key={code} type="button" lang={code} aria-pressed={translation?.lang === code} onClick={() => void translate(code)}
                className="shrink-0 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs hover:bg-[var(--paper)] aria-pressed:bg-[var(--ink)] aria-pressed:text-[var(--sheet)]">
                {name}
              </button>
            ))}
          </div>
          {status && <p role="status" className="muted px-2.5 py-2 text-xs">{status}</p>}
          {translation && (
            <div className="line mt-1 border-t px-2.5 py-2">
              <p lang={translation.lang} dir="auto" className="whitespace-pre-line">{translation.text}</p>
              <div className="muted mt-2 flex items-center justify-between gap-2 text-xs">
                <span>Tradução automática, pode ter erros</span>
                <button type="button" aria-label="Fechar tradução" title="Fechar" className="grid h-7 w-7 place-items-center rounded-lg hover:bg-[var(--paper)]"
                  onClick={() => setTranslation(null)}><X size={14} /></button>
              </div>
            </div>
          )}
        </div>
      )}
      {open && !!chips.length && (
        // cada botão estica para a linha ir até ao fim direito da caixa
        <div ref={chipsRef} className="flex w-full flex-wrap gap-2">
          {chips.map(([key, label]) => (
            <button key={key} type="button" disabled={busy} className="btn min-h-11 flex-1 whitespace-nowrap rounded-full text-sm disabled:opacity-40" onClick={() => onSend(label)}>
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}