import React from 'react';

interface CalendarDayProps {
  day: number;
  pnl: number;
  tradesCount: number;
  mediaCounts: {
    temp: number;
    export_ready: number;
    expired: number;
  };
  isToday: boolean;
  onClick: () => void;
}

export const CalendarDay: React.FC<CalendarDayProps> = ({ 
  day, 
  pnl, 
  tradesCount, 
  mediaCounts,
  isToday, 
  onClick 
}) => {
  const pnlColor = pnl > 0 ? 'text-[var(--success-green)]' : pnl < 0 ? 'text-[var(--danger-red)]' : 'text-[var(--text-muted)]';
  const badges: Array<{ label: string; count: number; tone: string }> = [
    { label: 'TEMP', count: mediaCounts.temp, tone: 'text-[var(--text-secondary)] border-[var(--border-subtle)]' },
    { label: 'EXPORT READY', count: mediaCounts.export_ready, tone: 'text-[var(--nav-blue)] border-[var(--nav-blue)]' },
    { label: 'EXPIRED', count: mediaCounts.expired, tone: 'text-[var(--danger-red)] border-[var(--danger-red)]' }
  ].filter((b) => b.count > 0);
  
  return (
    <div 
      onClick={onClick}
      className={`
        relative h-full min-h-[120px] border border-[var(--border-subtle)] p-2 flex flex-col justify-between cursor-pointer transition-colors group
        hover:bg-[var(--bg-surface-hover)] hover:border-[var(--text-secondary)]
        ${isToday ? 'bg-[var(--bg-surface)] border-[var(--border-focus)]' : 'bg-[var(--bg-surface)]'}
      `}
    >
      {/* Date Header */}
      <div className="flex justify-between items-start">
        <span className={`text-xs font-mono-terminal ${isToday ? 'text-[var(--text-primary)] font-semibold' : 'text-[var(--text-muted)]'}`}>
          {day}
        </span>
        {badges.length > 0 && (
          <div className="flex gap-1">
            {badges.map((badge) => (
              <span
                key={badge.label}
                className={`text-[9px] px-1 py-[1px] border rounded-sm font-mono-terminal uppercase tracking-[0.08em] ${badge.tone}`}
              >
                {badge.label}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Stats Content */}
      {tradesCount > 0 ? (
        <div className="text-right">
           <div className={`text-sm font-mono-terminal font-bold tracking-tight ${pnlColor}`}>
             {pnl > 0 ? '+' : ''}{pnl.toFixed(2)}
           </div>
           <div className="text-[10px] text-[var(--text-muted)] uppercase mt-1">
             {tradesCount} TRADES
           </div>
        </div>
      ) : (
        // Empty State Placeholder
        <div className="flex-1 flex items-center justify-center opacity-0 group-hover:opacity-10 transition-opacity">
           <span className="text-2xl text-[var(--text-muted)]">+</span>
        </div>
      )}
    </div>
  );
};
