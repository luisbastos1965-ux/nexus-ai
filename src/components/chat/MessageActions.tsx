'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Plus, Share2, Square, Volume2 } from 'lucide-react';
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
  const [can, setCan] = useState({ speak: false, share: false });
  const reading = useRef(false);
  const chipsRef = useRef<HTMLDivElement>(null);

  // Só no cliente: cada botão aparece apenas se o browser o suportar
  useEffect(() => {
    setCan({ speak: 'speechSynthesis' in window, share: typeof navigator.share === 'function' });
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

  async function copy() {
    try {
      await navigator.clipboard.writeText(plain(message.content));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {} // sem permissão ou fora de HTTPS
  }

  const icon = (label: string, child: React.ReactNode, onClick: () => void, pressed?: boolean) => (
    <button type="button" title={label} aria-label={label} aria-pressed={pressed} onClick={onClick}
      className={`grid h-8 w-8 place-items-center rounded-lg hover:bg-[var(--paper)] ${pressed ? '' : 'muted'}`}>
      {child}
    </button>
  );

  const chips = isLast && message.citations?.length && !message.quiz
    ? Object.entries(FOLLOW_UPS).filter(([key]) => key !== 'criteria' || message.citations?.some((c) => c.criteria))
    : [];

  return (
    <div className="mt-2 grid gap-2 whitespace-normal">
      <div className="flex items-center">
        {/* rodado 180° para o quadrado inteiro ficar em cima, à esquerda */}
        {icon(copied ? 'Copiado' : 'Copiar', copied ? <Check size={16} /> : <Copy size={16} className="rotate-180" />, () => void copy())}
        {can.speak && icon(speaking ? 'Parar leitura' : 'Ouvir', speaking ? <Square size={14} /> : <Volume2 size={16} />, listen, speaking)}
        {can.share && icon('Partilhar', <Share2 size={16} />, () => void navigator.share({ text: plain(message.content) }).catch(() => {}))}
        {!!chips.length && icon(open ? 'Fechar ferramentas' : 'Mais ferramentas',
          <Plus size={18} className={`transition-transform ${open ? 'rotate-45' : ''}`} />, () => setOpen(!open), open)}
      </div>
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