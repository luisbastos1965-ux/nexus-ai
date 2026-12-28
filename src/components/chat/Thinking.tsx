'use client';
import { useEffect, useState, type ReactNode } from 'react';

export function Thinking() {
  return (
    <div role="status" className="sheet flex w-fit items-center gap-2 rounded-2xl px-4 py-3 text-sm">
      <style>{`.dot{width:.4rem;height:.4rem;border-radius:9999px;background:currentColor;animation:dot 1s infinite ease-in-out}
@keyframes dot{0%,60%,100%{opacity:.25;transform:none}30%{opacity:1;transform:translateY(-.3rem)}}`}</style>
      <span className="muted">Nexus está a pensar</span>
      {[0, 1, 2].map((i) => <span key={i} className="dot" style={{ animationDelay: `${i * 0.15}s` }} />)}
    </div>
  );
}

interface Props { text: string; render(t: string): ReactNode; onTick(): void; onDone(): void }

/** Escreve o texto aos poucos (no máximo cerca de 4 s). Um clique mostra tudo. */
export function Typewriter({ text, render, onTick, onDone }: Props) {
  const [n, setN] = useState(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? text.length : 0);

  useEffect(() => {
    onTick();
    if (n >= text.length) { onDone(); return; }
    const t = setTimeout(() => setN(n + Math.max(2, Math.ceil(text.length / 150))), 25);
    return () => clearTimeout(t);
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps

  let part = text.slice(0, n);
  if ((part.match(/\*\*/g)?.length ?? 0) % 2) part += '**'; // fecha o negrito a meio
  return <div onClick={() => setN(text.length)}>{render(part)}▍</div>;
}
