import React from 'react';

interface CalendarDayProps {
  day: number;
  pnl: number;
  tradesCount: number;
  isToday: boolean;
  onClick: () => void;
}

export const CalendarDay: React.FC<CalendarDayProps> = ({ 
  day, 
  pnl, 
  tradesCount, 
  isToday, 
  onClick 
}) => {
  const pnlColor = pnl > 0 ? 'text-[var(--success-green)]' : pnl < 0 ? 'text-[var(--danger-red)]' : 'text-[var(--text-muted)]';
  
  return (
    <div 
      onClick={onClick}
      className={`
        relative h-28 border border-[var(--border-subtle)] p-2 flex flex-col justify-between cursor-pointer transition-all group
        hover:bg-[var(--bg-surface-hover)] hover:border-[var(--text-secondary)]
        ${isToday ? 'bg-[rgba(217,119,6,0.05)] border-[var(--accent-primary)]' : 'bg-[var(--bg-surface)]'}
      `}
    >
      {/* Date Header */}
      <div className="flex justify-between items-start">
        <span className={`text-xs font-mono-terminal ${isToday ? 'text-[var(--accent-primary)] font-bold' : 'text-[var(--text-muted)]'}`}>
          {day}
        </span>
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