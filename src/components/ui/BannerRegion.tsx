import React from 'react';

export type BannerLevel = 'info' | 'success' | 'warn' | 'error';

export interface BannerItem {
  id: string;
  level: BannerLevel;
  message: string;
}

interface BannerRegionProps {
  items: BannerItem[];
  onDismiss: (id: string) => void;
}

const levelLabels: Record<BannerLevel, string> = {
  info: 'INFO',
  success: 'SUCCESS',
  warn: 'WARN',
  error: 'ERROR'
};

export const BannerRegion: React.FC<BannerRegionProps> = ({ items, onDismiss }) => {
  if (items.length === 0) return null;

  return (
    <div className="pointer-events-none flex flex-col gap-2 p-2">
      {items.map((item) => (
        <div
          key={item.id}
          className="pointer-events-auto flex items-start justify-between gap-3 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[11px] text-[var(--text-primary)]"
        >
          <div className="flex items-start gap-3">
            <span className="text-[10px] font-mono-terminal uppercase tracking-[0.12em] text-[var(--text-secondary)]">
              {levelLabels[item.level]}
            </span>
            <span>{item.message}</span>
          </div>
          <button
            onClick={() => onDismiss(item.id)}
            className="text-[10px] font-mono-terminal text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            [X]
          </button>
        </div>
      ))}
    </div>
  );
};
