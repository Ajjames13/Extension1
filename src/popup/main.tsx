import React, { useState } from 'react';
import ReactDOM from 'react-dom/client';
import { TradeEntryForm } from '../components/Journal/TradeEntryForm';
import { ChecklistEditor } from '../components/ChecklistEditor/ChecklistEditor';
import '../shared/app.css';

const PopupLayout = () => {
  const [activeTab, setActiveTab] = useState<'EXECUTE' | 'PREP'>('EXECUTE');

  return (
    <div className="w-[450px] min-h-[600px] bg-[var(--bg-gunmetal)] flex flex-col font-inter text-[var(--text-primary)]">
      
      {/* Top Bar: Status & Mode */}
      <div className="flex items-center justify-between p-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="flex items-center gap-2">
           <div className="w-2 h-2 rounded-full bg-[var(--success-green)] shadow-[0_0_8px_var(--success-green)] animate-pulse" />
           <span className="text-xs font-mono-terminal font-bold tracking-widest text-[var(--text-secondary)]">
             SYSTEM ONLINE
           </span>
        </div>
        
        {/* Tab Switcher (Optional if you want to focus) */}
        <div className="flex gap-1 bg-[var(--bg-gunmetal)] p-1 border border-[var(--border-subtle)]">
           <button 
             onClick={() => setActiveTab('PREP')}
             className={`px-3 py-1 text-[10px] font-mono-terminal font-bold transition-all ${activeTab === 'PREP' ? 'bg-[var(--accent-primary)] text-white' : 'text-[var(--text-muted)] hover:text-white'}`}
           >
             PREP
           </button>
           <button 
             onClick={() => setActiveTab('EXECUTE')}
             className={`px-3 py-1 text-[10px] font-mono-terminal font-bold transition-all ${activeTab === 'EXECUTE' ? 'bg-[var(--accent-primary)] text-white' : 'text-[var(--text-muted)] hover:text-white'}`}
           >
             EXEC
           </button>
        </div>
      </div>

      {/* Main Content Area - Scrollable */}
      <div className="flex-1 overflow-y-auto scrollbar-thin">
        
        {/* PREP MODE: Full Checklist Management */}
        {activeTab === 'PREP' && (
           <div className="p-2 animate-in fade-in slide-in-from-top-2 duration-200">
              <ChecklistEditor />
           </div>
        )}

        {/* EXECUTE MODE: Compact Checklist + Trade Form */}
        {activeTab === 'EXECUTE' && (
          <div className="flex flex-col gap-0 animate-in fade-in slide-in-from-right-2 duration-200">
             
             {/* Mini Checklist Context (Always visible in Exec mode for safety) */}
             <div className="border-b border-[var(--border-subtle)] bg-[rgba(0,0,0,0.2)]">
                <ChecklistEditor /> 
             </div>

             {/* The Recording / Trade Entry */}
             <TradeEntryForm />
          </div>
        )}
      </div>

      {/* Footer Status */}
      <div className="p-1 text-center bg-[var(--bg-surface)] border-t border-[var(--border-subtle)]">
         <span className="text-[10px] font-mono-terminal text-[var(--text-muted)]">
            TRADER.TERMINAL v2.1 // CONNECTED
         </span>
      </div>
    </div>
  );
};

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <PopupLayout />
  </React.StrictMode>
);