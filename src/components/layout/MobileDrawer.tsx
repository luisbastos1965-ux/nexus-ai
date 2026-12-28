'use client';
import { useEffect, type ReactNode } from 'react';

interface Props {
  open: boolean;
  onClose(): void;
  children: ReactNode;
}

/** Gaveta para telemóvel: fica sempre montada e só anima transform e opacity. */
export default function MobileDrawer({ open, onClose, children }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <div className="md:hidden">
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`fixed inset-0 z-30 touch-none bg-black/40 transition-opacity duration-300 motion-reduce:transition-none ${
          open ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />
      {/* visibility: esconde a gaveta do teclado e dos leitores de ecrã só depois de fechar */}
      <div
        className={`fixed left-0 top-0 z-40 h-dvh w-[min(18rem,85vw)] overscroll-contain transition-[transform,translate,visibility] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${
          open ? 'visible translate-x-0' : 'invisible -translate-x-full'
        }`}
      >
        {children}
      </div>
    </div>
  );
}
