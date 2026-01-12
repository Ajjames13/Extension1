import React, { useState } from 'react';
import { MonthView } from '../Calendar/MonthView';
import { SettingsPage } from '../SettingsPage/SettingsPage';

type ViewState = 'JOURNAL' | 'SETTINGS';

export const DashboardLayout: React.FC = () => {
  const [currentView, setCurrentView] = useState<ViewState>('JOURNAL');

  return (
    <div className="flex min-h-screen bg-[var(--bg-gunmetal)] text-[var(--text-primary)] font-inter">
      
      {/* 1. SIDEBAR NAVIGATION */}
      <div className="w-64 bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] flex flex-col">
        <div className="p-6 border-b border-[var(--border-subtle)]">
          <h1 className="text-lg font-bold tracking-tighter text-[var(--text-primary)]">
             TRADER<span className="text-[var(--nav-blue)]">.TERMINAL</span>
          </h1>
          <div className="text-[10px] text-[var(--text-secondary)] font-mono-terminal mt-1 uppercase tracking-[0.12em]">
             DASHBOARD // REVIEW
          </div>
        </div>

        <nav className="flex-1 p-4 flex flex-col gap-2">
          <button 
            onClick={() => setCurrentView('JOURNAL')}
            className={`w-full text-left px-4 py-3 text-sm font-medium transition-colors bg-transparent ${currentView === 'JOURNAL' ? 'bg-[rgba(58,110,165,0.12)] text-[var(--nav-blue)] border-r-2 border-[var(--nav-blue)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'}`}
          >
            CALENDAR / PnL
          </button>
          
          <button 
            onClick={() => setCurrentView('SETTINGS')}
            className={`w-full text-left px-4 py-3 text-sm font-medium transition-colors bg-transparent ${currentView === 'SETTINGS' ? 'bg-[rgba(58,110,165,0.12)] text-[var(--nav-blue)] border-r-2 border-[var(--nav-blue)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'}`}
          >
            SETTINGS & CONFIG
          </button>
        </nav>

        {/* Footer Stats */}
        <div className="p-4 border-t border-[var(--border-subtle)]">
           <div className="text-[12px] text-[var(--text-secondary)] uppercase tracking-[0.08em] mb-2">Month PnL</div>
           <div className="text-[14px] font-mono-terminal font-semibold text-[var(--success-green)]">
             +$0.00
           </div>
        </div>
      </div>

      {/* 2. MAIN CONTENT AREA */}
      <div className="flex-1 p-8 overflow-hidden flex flex-col min-h-0">
        
        {currentView === 'JOURNAL' && (
          <div className="flex-1 overflow-y-auto min-h-0">
             <MonthView />
          </div>
        )}

        {currentView === 'SETTINGS' && (
          <div className="flex-1 overflow-y-auto animate-in fade-in slide-in-from-left-2 duration-150">
            <div className="max-w-4xl">
              <SettingsPage />
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
