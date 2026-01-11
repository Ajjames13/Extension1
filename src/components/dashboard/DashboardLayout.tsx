import React, { useState } from 'react';
import { MonthView } from '../Calendar/MonthView';
import { ChecklistEditor } from '../ChecklistEditor/ChecklistEditor'; // Reusing for settings/admin view

type ViewState = 'JOURNAL' | 'SETTINGS';

export const DashboardLayout: React.FC = () => {
  const [currentView, setCurrentView] = useState<ViewState>('JOURNAL');

  return (
    <div className="flex min-h-screen bg-[var(--bg-gunmetal)] text-[var(--text-primary)] font-inter">
      
      {/* 1. SIDEBAR NAVIGATION */}
      <div className="w-64 bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] flex flex-col">
        <div className="p-6 border-b border-[var(--border-subtle)]">
          <h1 className="text-lg font-bold tracking-tighter text-[var(--text-primary)]">
             TRADER<span className="text-[var(--accent-primary)]">.TERMINAL</span>
          </h1>
          <div className="text-[10px] text-[var(--text-secondary)] font-mono-terminal mt-1">
             DASHBOARD // REVIEW
          </div>
        </div>

        <nav className="flex-1 p-4 flex flex-col gap-2">
          <button 
            onClick={() => setCurrentView('JOURNAL')}
            className={`w-full text-left px-4 py-3 text-sm font-medium transition-all ${currentView === 'JOURNAL' ? 'bg-[var(--accent-glow)] text-[var(--accent-primary)] border-r-2 border-[var(--accent-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}
          >
            CALENDAR / PnL
          </button>
          
          <button 
            onClick={() => setCurrentView('SETTINGS')}
            className={`w-full text-left px-4 py-3 text-sm font-medium transition-all ${currentView === 'SETTINGS' ? 'bg-[var(--accent-glow)] text-[var(--accent-primary)] border-r-2 border-[var(--accent-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}
          >
            SETTINGS & CONFIG
          </button>
        </nav>

        {/* Footer Stats */}
        <div className="p-4 border-t border-[var(--border-subtle)]">
           <div className="text-xs text-[var(--text-secondary)] uppercase tracking-wider mb-2">Month PnL</div>
           <div className="text-xl font-mono-terminal font-bold text-[var(--success-green)]">
             +$0.00
           </div>
        </div>
      </div>

      {/* 2. MAIN CONTENT AREA */}
      <div className="flex-1 p-8 overflow-hidden flex flex-col">
        
        {currentView === 'JOURNAL' && (
          <div className="flex-1 overflow-y-auto">
             <MonthView />
          </div>
        )}

        {currentView === 'SETTINGS' && (
          <div className="max-w-2xl animate-in fade-in slide-in-from-left-2 duration-300">
             <h2 className="text-xl font-bold mb-6 text-[var(--text-primary)] uppercase tracking-widest">
               System Configuration
             </h2>
             
             {/* Example Setting: Checklist Config */}
             <div className="mb-8">
               <h3 className="text-sm font-bold text-[var(--text-secondary)] mb-4 uppercase">
                  Execution Checklist Defaults
               </h3>
               <ChecklistEditor />
             </div>

             {/* Placeholder for future Recorder settings */}
             <div className="p-4 border border-[var(--border-subtle)] bg-[var(--bg-surface)] opacity-50">
               <h3 className="text-sm font-bold text-[var(--text-muted)] mb-2">RECORDER DEFAULTS (PHASE 4)</h3>
               <div className="grid grid-cols-2 gap-4 text-xs font-mono-terminal text-[var(--text-muted)]">
                 <div>Target Duration: 60s</div>
                 <div>Auto-Trim: 2000ms</div>
               </div>
             </div>
          </div>
        )}

      </div>
    </div>
  );
};