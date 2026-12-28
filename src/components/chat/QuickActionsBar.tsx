'use client';

import { QUICK_ACTIONS, type QuickActionType } from '@/lib/llm';
import type { BlockFilter, Scope } from '@/lib/types';

interface QuickActionsBarProps {
  blockFilter: BlockFilter;
  scope?: Scope;
  isLoading?: boolean;
  onSelect: (action: QuickActionType, label: string) => void;
}

export function QuickActionsBar({
  blockFilter,
  scope,
  isLoading = false,
  onSelect,
}: QuickActionsBarProps) {
  return (
    <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label="Ações rápidas">
      {QUICK_ACTIONS.map(({ action, label, description, requiresBlock }) => {
        const disabled = isLoading || (requiresBlock && blockFilter === 'ALL' && !scope);
        return (
          <button
            key={action}
            type="button"
            title={description}
            disabled={disabled}
            onClick={() => onSelect(action, label)}
            className="rounded-full border border-slate-700/70 bg-slate-900/70 px-3 py-1 text-xs font-medium text-slate-200 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
