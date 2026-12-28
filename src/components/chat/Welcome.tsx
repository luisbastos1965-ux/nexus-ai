'use client';

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

const INTRO_MS = 1500; // tempo para a frase aparecer antes do primeiro salto
const DURATION = 3100; // duração do salto, em ms

const css = `
.wl-in{display:inline-block;opacity:0;animation:wl-in .8s cubic-bezier(.22,1,.36,1) forwards}
@keyframes wl-in{from{opacity:0;translate:0 .45em;filter:blur(4px)}to{opacity:1;translate:0 0;filter:blur(0)}}
.wl-slot{position:relative;display:inline-block;white-space:nowrap;line-height:1.5;font-weight:700}
.wl-ghost{visibility:hidden;padding:0 .4em}
.wl-box,.wl-words{position:absolute;inset:0;display:grid;place-items:center}
.wl-box{border:2px dashed var(--line);border-radius:.3em;will-change:transform}
.wl-words{cursor:pointer;z-index:1;will-change:transform}
/* quando a caixa sai, a frase fecha o espaço que ela deixou */
.wl-near{display:inline-block;transition:translate .6s cubic-bezier(.22,1,.36,1)}
.wl-gone .wl-after{translate:-.4em 0}
@media (min-width:768px){.wl-gone .wl-before{translate:.4em 0}}
@media (prefers-reduced-motion:reduce){.wl-in{animation:none;opacity:1}}
`;

// ---------- Movimento ----------
// p vai de 0 a 1 dentro de cada fase; y é medido em "alturas de caixa" para o lado do salto.

type Pose = { y: number; sx: number; sy: number };

const wave = (p: number) => Math.sin(Math.PI * p);
const clamp = (p: number) => Math.min(1, Math.max(0, p));
const smooth = (p: number) => p * p * (3 - 2 * p);
const pose = (y: number, sy: number): Pose => ({ y, sy, sx: 1 + (1 - sy) * 0.6 }); // achatar alarga

// Salto em parábola; estica a meio da subida e da descida
const jump = (from: number, to: number, height: number) => (p: number) =>
  pose(from + (to - from) * p + 4 * height * p * (1 - p), 1 + 0.3 * wave(p) * (1 - 2 * p) ** 2);

// Contacto: achata e recupera, sem largar a superfície
const squash = (at: number, amount: number) => (p: number) => {
  const sy = 1 - amount * wave(p);
  return pose(at - (1 - sy) / 2, sy);
};

const PHASES: [end: number, move: (p: number) => Pose][] = [
  [300, squash(0, 0.24)], // ganha balanço
  [920, jump(0, 1, 1.7)], // salta para fora
  [1130, squash(1, 0.24)], // cai em cima da caixa
  [1820, jump(1, 1, 1.8)],
  [2080, squash(1, 0.4)], // pisa com força
  [2680, jump(1, 0, 0.9)], // aterra no lugar da caixa
  [DURATION, (p) => pose(0, 1 - 0.13 * Math.sin(2 * Math.PI * p) * (1 - p) ** 2)], // assenta
];

function wordsAt(t: number): Pose {
  let start = 0;
  for (const [end, move] of PHASES) {
    if (t <= end) return move((t - start) / (end - start));
    start = end;
  }
  return pose(0, 1);
}

const LAUNCH = 1950; // instante em que a caixa é disparada

type Props = {
  /** true enquanto a animação de entrada corre (a barra de escrita fica escondida) */
  onIntro?: (running: boolean) => void;
};

export default function Welcome({ onIntro }: Props) {
  const box = useRef<HTMLSpanElement>(null);
  const words = useRef<HTMLSpanElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const playing = useRef<Animation[]>([]);
  const timer = useRef(0);

  // Antes de pintar, para a barra não piscar. Um toque ou uma tecla mostra-a sem esperar.
  const done = useCallback(() => onIntro?.(false), [onIntro]);
  useLayoutEffect(() => {
    onIntro?.(true);
    window.addEventListener('pointerdown', done);
    window.addEventListener('keydown', done);
    return () => {
      window.removeEventListener('pointerdown', done);
      window.removeEventListener('keydown', done);
      done();
    };
  }, [onIntro, done]);

  const reset = useCallback(() => {
    window.clearTimeout(timer.current);
    playing.current.forEach((x) => x.cancel());
    playing.current = [];
    if (box.current) box.current.style.cssText = 'animation-delay:.54s';
    title.current?.classList.remove('wl-gone');
  }, []);

  const hop = useCallback(() => {
    const b = box.current, w = words.current;
    if (!b || !w) return;

    // Computador: as palavras saltam por cima e a caixa sai por baixo. Telemóvel: ao contrário.
    const s = window.matchMedia('(min-width: 768px)').matches ? -1 : 1;
    const r = b.getBoundingClientRect();
    const h = r.height;
    const away = s < 0 ? window.innerHeight - r.top + h * 2 : -(r.bottom + h * 2); // para lá do ecrã

    // "fixed" para a caixa não ser cortada pela zona da conversa
    Object.assign(b.style, {
      position: 'fixed', inset: 'auto', left: `${r.left}px`, top: `${r.top}px`,
      width: `${r.width}px`, height: `${h}px`, animation: 'none', opacity: '1',
    });

    const boxAt = (t: number) => {
      // toques: a caixa cede para o lado oposto ao das palavras
      const tap = wave(clamp((t - 920) / 260));
      const press = smooth(clamp((t - 1820) / (LAUNCH - 1820)));
      const fly = clamp((t - LAUNCH) / 850);
      const give = -s * h * (0.16 * tap + 0.14 * press);
      const sy = t < LAUNCH ? 1 - 0.2 * tap - 0.28 * press : 0.72 + 0.28 * smooth(clamp(fly * 4)) + 0.2 * wave(fly);
      // arranca já com velocidade e vai acelerando
      const y = give + (away - give) * (0.3 * fly + 0.7 * fly * fly);
      return `translateY(${y}px) rotate(${-9 * smooth(fly)}deg) scale(${1 + (1 - sy) * 0.5}, ${sy})`;
    };

    const times = Array.from({ length: Math.ceil(DURATION / 16) + 1 }, (_, i) => Math.min(DURATION, i * 16));
    const timing: KeyframeAnimationOptions = { duration: DURATION, fill: 'both', easing: 'linear' };
    playing.current = [
      w.animate(
        times.map((t) => {
          const p = wordsAt(t);
          return { offset: t / DURATION, transform: `translateY(${s * p.y * h}px) scale(${p.sx}, ${p.sy})` };
        }),
        timing
      ),
      b.animate(times.map((t) => ({ offset: t / DURATION, transform: boxAt(t) })), timing),
    ];
    // já fora do ecrã: esconde, para não reaparecer se a janela crescer
    playing.current[1].onfinish = () => { b.style.visibility = 'hidden'; title.current?.classList.add('wl-gone'); done(); };
  }, [done]);

  const play = useCallback((delay: number) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
    reset();
    timer.current = window.setTimeout(hop, delay);
  }, [hop, reset, done]);

  useEffect(() => {
    play(INTRO_MS);
    return reset;
  }, [play, reset]);

  const word = (text: string, i: number) => (
    <span className="wl-in" style={{ animationDelay: `${i * 0.18}s` }}>{text}</span>
  );

  return (
    <div className="grid h-full place-items-center px-4">
      <style>{css}</style>
      <h1 ref={title} className="display text-center text-3xl leading-[1.6]" aria-label="Pronto para pensar fora da caixa?">
        <span aria-hidden>
          <span className="wl-near wl-before">{word('Pronto', 0)} {word('para', 1)} {word('pensar', 2)}</span>{' '}
          <span className="whitespace-nowrap">
            <span className="wl-slot">
              <span className="wl-ghost">fora da caixa</span>
              <span ref={box} className="wl-box wl-in" style={{ animationDelay: '.54s' }} />
              {/* tocar nas palavras repete o salto (a caixa volta primeiro) */}
              <span ref={words} className="wl-words" onClick={() => play(500)}>
                {word('fora da caixa', 4)}
              </span>
            </span>
            <span className="wl-near wl-after ml-[.12em]">{word('?', 5)}</span>
          </span>
        </span>
      </h1>
    </div>
  );
}