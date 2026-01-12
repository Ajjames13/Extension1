import React from 'react';
import { Trade } from '../../storage/db';
import { TerminalButton } from '../ui/TerminalButton';

interface DayDetailProps {
  dateStr: string;
  trades: Trade[];
  onClose: () => void;
}

export const DayDetail: React.FC<DayDetailProps> = ({ dateStr, trades, onClose }) => {
  
  const openEditor = (tradeId: string) => {
    // Open editor.html in a new tab with the trade ID
    const url = chrome.runtime.getURL(`editor.html?tradeId=${tradeId}`);
    window.open(url, '_blank');
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div className="w-full max-w-2xl bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)] flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="p-4 border-b border-[var(--border-subtle)] flex justify-between items-center bg-[var(--bg-surface)]">
          <h2 className="text-[13px] font-semibold font-inter tracking-[0.08em] uppercase text-[var(--text-primary)]">
            LOG // {dateStr}
          </h2>
          <button onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] font-mono-terminal">
            [ESC]
          </button>
        </div>

        {/* Content */}
        <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-3">
          {trades.length === 0 ? (
            <div className="text-center text-[var(--text-muted)] py-10 font-mono-terminal">
              NO ACTIVITY RECORDED
            </div>
          ) : (
            trades.map((trade) => (
              <div key={trade.id} className="p-4 border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--text-secondary)] transition-colors group">
                <div className="flex justify-between mb-2">
                   <div className="flex gap-2 items-center">
                     <span className="text-[10px] font-semibold uppercase tracking-[0.08em] px-2 py-0.5 bg-[var(--bg-input)] text-[var(--text-primary)] border border-[var(--border-subtle)]">
                        {trade.side.toUpperCase()}
                     </span>
                     <span className="font-semibold text-[var(--text-primary)] font-mono-terminal">
                       {trade.instrument}
                     </span>
                     <span className="text-xs text-[var(--text-muted)]">
                       {trade.setupTag}
                     </span>
                   </div>
                   
                   <span className={`font-mono-terminal font-semibold text-[14px] ${(trade.pnl || 0) >= 0 ? 'text-[var(--success-green)]' : 'text-[var(--danger-red)]'}`}>
                     {(trade.pnl || 0) > 0 ? '+' : ''}{trade.pnl?.toFixed(2) || '0.00'}
                   </span>
                </div>
                
                <div className="flex justify-between items-end mt-2 pt-2 border-t border-[var(--border-subtle)] opacity-50 group-hover:opacity-100 transition-opacity">
                   <div className="text-xs text-[var(--text-secondary)] flex flex-col gap-1">
                     <span>RISK: {trade.stopLossReason}</span>
                     <span className="text-[10px] font-mono-terminal text-[var(--text-muted)] uppercase tracking-[0.12em]">
                       MEDIA: {trade.clipId ? 'READY' : 'NONE'}
                     </span>
                   </div>
                   
                   {/* ACTION BUTTON */}
                   {trade.clipId ? (
                     <TerminalButton 
                        size="sm" 
                        variant="secondary"
                        onClick={() => trade.id && openEditor(trade.id)}
                     >
                        OPEN EDITOR
                     </TerminalButton>
                   ) : (
                     <span className="text-xs text-[var(--text-muted)] font-mono-terminal">
                       NO MEDIA
                     </span>
                   )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
