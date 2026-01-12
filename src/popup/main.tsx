import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { TradeEntryForm } from '../components/Journal/TradeEntryForm';
import { ChecklistEditor } from '../components/ChecklistEditor/ChecklistEditor';
import { BannerRegion, BannerItem, BannerLevel } from '../components/ui/BannerRegion';
import { SystemStatusCluster } from '../components/ui/SystemStatusCluster';
import '../shared/app.css';
import { PopupPreferences, getPopupPreferences } from '../storage/popupPreferencesStore';
import { enforceTempMediaRetention } from '../storage/mediaCache';

const PopupLayout = () => {
  const [activeTab, setActiveTab] = useState<'EXECUTE' | 'PREP'>('EXECUTE');
  const [popupPreferences, setPopupPreferences] = useState<PopupPreferences | null>(null);
  const [banners, setBanners] = useState<BannerItem[]>([]);
  const [readyState, setReadyState] = useState(false);
  const [checklistReady, setChecklistReady] = useState(false);
  const [checklistSelection, setChecklistSelection] = useState<Set<number>>(new Set());
  const [mediaState, setMediaState] = useState<'none' | 'temp' | 'library_raw' | 'export_ready' | 'expired'>('none');
  const [recorderState, setRecorderState] = useState<'IDLE' | 'ARMING' | 'RECORDING' | 'STOPPING' | 'TEMP_SAVED'>('IDLE');
  const openDashboard = () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
  };

  useEffect(() => {
    enforceTempMediaRetention().catch((error) => {
      console.warn('>> TEMP MEDIA RETENTION FAILED', error);
    });
  }, []);

  useEffect(() => {
    let isMounted = true;
    getPopupPreferences().then((prefs) => {
      if (!isMounted) return;
      setPopupPreferences(prefs);
      setActiveTab(prefs.defaultTab);
    });
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const handleMessage = (msg: any) => {
      if (msg.type === 'RECORDING_STATUS') {
        setRecorderState(msg.state);
      }
    };
    chrome.runtime.onMessage.addListener(handleMessage);
    chrome.runtime.sendMessage(
      { type: 'CMD_GET_RECORDER_STATE' },
      (response: { state?: 'IDLE' | 'ARMING' | 'RECORDING' | 'STOPPING' | 'TEMP_SAVED' } | null) => {
      if (chrome.runtime.lastError) return;
      if (response?.state) setRecorderState(response.state);
      }
    );
    return () => chrome.runtime.onMessage.removeListener(handleMessage);
  }, []);

  const dismissBanner = (id: string) => {
    setBanners((prev) => prev.filter((item) => item.id !== id));
  };

  const pushBanner = (level: BannerLevel, message: string) => {
    const id = crypto.randomUUID();
    setBanners((prev) => [...prev, { id, level, message }]);
    if (level === 'success' || level === 'info') {
      setTimeout(() => dismissBanner(id), 2500);
    }
  };

  const showChecklistInExecute = popupPreferences?.showChecklistInExecute ?? true;
  const isCompact = popupPreferences?.compactMode ?? false;
  const sizeClass = isCompact ? 'w-[420px] min-h-[560px]' : 'w-[520px] min-h-[720px]';

  return (
    <div className={`${sizeClass} bg-[var(--bg-gunmetal)] flex flex-col font-inter text-[var(--text-primary)] relative`}>
      <SystemStatusCluster recorderState={recorderState} ready={readyState} mediaState={mediaState} />
      
      {/* Top Bar: Status & Mode */}
      <div className="flex items-center justify-between p-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="flex items-center gap-2">
           <div className="w-2 h-2 rounded-full bg-[var(--border-subtle)]" />
           <span className="text-[11px] font-mono-terminal font-semibold uppercase tracking-[0.12em] text-[var(--text-secondary)]">
             SYSTEM ONLINE
           </span>
        </div>
        
        <div className="flex items-center gap-2">
          <button
            onClick={openDashboard}
            className="px-2 py-1 text-[10px] font-mono-terminal font-semibold uppercase tracking-[0.12em] text-[var(--nav-blue)] border border-[var(--border-subtle)] hover:border-[var(--nav-blue)] hover:bg-[rgba(58,110,165,0.08)] transition-colors"
          >
            DASH
          </button>
          {/* Tab Switcher (Optional if you want to focus) */}
          <div className="flex gap-1 bg-[var(--bg-gunmetal)] p-1 border border-[var(--border-subtle)]">
           <button 
             onClick={() => setActiveTab('PREP')}
             className={`px-3 py-1 text-[10px] font-mono-terminal font-semibold transition-colors ${activeTab === 'PREP' ? 'bg-[rgba(58,110,165,0.12)] text-[var(--nav-blue)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}
           >
             PREP
           </button>
           <button 
             onClick={() => setActiveTab('EXECUTE')}
             className={`px-3 py-1 text-[10px] font-mono-terminal font-semibold transition-colors ${activeTab === 'EXECUTE' ? 'bg-[rgba(58,110,165,0.12)] text-[var(--nav-blue)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}
           >
             EXEC
           </button>
          </div>
        </div>
      </div>

      {/* Main Content Area - Scrollable */}
      <div className="flex-1 overflow-y-auto scrollbar-thin">
        <BannerRegion items={banners} onDismiss={dismissBanner} />
        
        {/* PREP MODE: Full Checklist Management */}
        {activeTab === 'PREP' && (
           <div className="p-2 animate-in fade-in slide-in-from-top-2 duration-150">
              <ChecklistEditor
                allowEdit={false}
                selectedIds={checklistSelection}
                onSelectionChange={setChecklistSelection}
                onReadyChange={setChecklistReady}
              />
           </div>
        )}

        {/* EXECUTE MODE: Compact Checklist + Trade Form */}
        {activeTab === 'EXECUTE' && (
          <div className="flex flex-col gap-0 animate-in fade-in slide-in-from-right-2 duration-150">
             
             {/* Mini Checklist Context (Always visible in Exec mode for safety) */}
             {showChecklistInExecute && (
               <div className="border-b border-[var(--border-subtle)] bg-[rgba(0,0,0,0.2)]">
                  <ChecklistEditor
                    allowEdit={false}
                    selectedIds={checklistSelection}
                    onSelectionChange={setChecklistSelection}
                    onReadyChange={setChecklistReady}
                  /> 
               </div>
             )}

             {/* The Recording / Trade Entry */}
             <TradeEntryForm
               onBanner={pushBanner}
               onReadyStateChange={setReadyState}
               onMediaStateChange={setMediaState}
               checklistReady={checklistReady}
               checklistSelection={checklistSelection}
             />
          </div>
        )}
      </div>

      {/* Footer Status */}
      <div className="p-1 text-center bg-[var(--bg-surface)] border-t border-[var(--border-subtle)]">
         <span className="text-[10px] font-mono-terminal text-[var(--text-muted)] uppercase tracking-[0.12em]">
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
