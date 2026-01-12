import React, { useState, useEffect } from 'react';
import { db, Trade } from '../../storage/db';
import { InstrumentSelector } from './InstrumentSelector';
import { StopLossInput } from './StopLossInput';
import { ConfidenceSelector } from './ConfidenceSelector';
import { TerminalInput } from '../ui/TerminalInput';
import { TerminalButton } from '../ui/TerminalButton';
import { FUTURES_INFO } from '../../shared/futuresinfo';

export const TradeEntryForm: React.FC = () => {
  // --- Form Data ---
  const [instrument, setInstrument] = useState('');
  const [side, setSide] = useState<'Long' | 'Short'>('Long');
  const [setupTag, setSetupTag] = useState('');
  const [sessionLabel, setSessionLabel] = useState('');
  const [entryPrice, setEntryPrice] = useState<number | ''>('');
  const [stopPrice, setStopPrice] = useState<number | ''>('');
  const [stopReason, setStopReason] = useState('');
  const [confidence, setConfidence] = useState(5);
  const [exitPrice, setExitPrice] = useState<number | ''>('');
  const [pnl, setPnl] = useState<number | ''>('');
  const [winLoss, setWinLoss] = useState<'Win' | 'Loss' | 'Breakeven' | ''>('');
  const [notes, setNotes] = useState('');
  const [isPnlManual, setIsPnlManual] = useState(false);

  // --- Recorder State ---
  const [recordingState, setRecordingState] = useState<'IDLE' | 'COUNTDOWN' | 'RECORDING'>('IDLE');
  const [activeClipId, setActiveClipId] = useState<string | null>(null);
  const [currentTradeId, setCurrentTradeId] = useState<string>(crypto.randomUUID());

  // --- UI State ---
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const isRecordingActive = recordingState !== 'IDLE';
  const [clipPreviewUrl, setClipPreviewUrl] = useState<string | null>(null);

  const fetchRecorderState = () =>
    new Promise<{ state?: 'IDLE' | 'COUNTDOWN' | 'RECORDING'; tradeId?: string | null } | null>((resolve) => {
      chrome.runtime.sendMessage({ type: 'CMD_GET_RECORDER_STATE' }, (response) => {
        const lastError = chrome.runtime.lastError;
        if (lastError) {
          resolve(null);
          return;
        }
        resolve(response ?? null);
      });
    });

  // 1. Listen for Recorder Updates from Service Worker
  useEffect(() => {
    const handleMessage = (msg: any) => {
      if (msg.type === 'RECORDING_STATUS') {
        setRecordingState(msg.state);
      }
      if (msg.type === 'RECORDING_SAVED') {
        setActiveClipId(msg.clipId);
        setRecordingState('IDLE');
        setStatusMsg('>> CLIP CAPTURED. READY TO COMMIT.');
      }
      if (msg.type === 'RECORDER_ERROR') {
        setRecordingState('IDLE');
        const detail = msg.error ? ` ${msg.error}` : '';
        setStatusMsg(`!! RECORDER ERROR.${detail}`);
      }
    };
    chrome.runtime.onMessage.addListener(handleMessage);
    return () => chrome.runtime.onMessage.removeListener(handleMessage);
  }, []);

  useEffect(() => {
    let isMounted = true;
    fetchRecorderState().then((response) => {
      if (!isMounted || !response) return;
      if (response.state) {
        setRecordingState(response.state);
      }
      if (response.state && response.state !== 'IDLE' && response.tradeId) {
        setCurrentTradeId(response.tradeId);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    if (!activeClipId) {
      setClipPreviewUrl(null);
      return;
    }
    db.clips.get(activeClipId).then((clip) => {
      if (!isMounted || !clip) return;
      const url = URL.createObjectURL(clip.blob);
      setClipPreviewUrl(url);
    });
    return () => {
      isMounted = false;
      setClipPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    };
  }, [activeClipId]);

  useEffect(() => {
    if (isPnlManual) return;
    if (!instrument || entryPrice === '' || exitPrice === '') {
      setPnl('');
      return;
    }
    const contract = FUTURES_INFO[instrument.toUpperCase()];
    if (!contract) return;
    const rawTicks = (exitPrice - entryPrice) / contract.tickSize;
    const directionalTicks = side === 'Short' ? -rawTicks : rawTicks;
    const calculated = directionalTicks * contract.tickValue;
    setPnl(Number(calculated.toFixed(2)));
  }, [instrument, entryPrice, exitPrice, side, isPnlManual]);

  // 2. Toggle Recording
  const handleRecordToggle = async () => {
    const response = await fetchRecorderState();
    const effectiveState = response?.state ?? recordingState;

    if (effectiveState === 'IDLE') {
      // Start
      setStatusMsg('');
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const activeTab = tabs[0];
        if (!activeTab?.id) {
          setStatusMsg('!! NO ACTIVE TAB FOUND !!');
          return;
        }
        chrome.tabCapture.getMediaStreamId({ targetTabId: activeTab.id }, (streamId: string) => {
          const lastError = chrome.runtime.lastError;
          if (lastError) {
            setRecordingState('IDLE');
            setStatusMsg(`!! CAPTURE ERROR: ${lastError.message.toUpperCase()} !!`);
            return;
          }
          if (!streamId) {
            setRecordingState('IDLE');
            setStatusMsg('!! CAPTURE PERMISSION DENIED !!');
            return;
          }
          setRecordingState('COUNTDOWN');
          chrome.runtime.sendMessage({ 
            type: 'CMD_START_TRADE', 
            tradeId: currentTradeId,
            streamId,
            tabId: activeTab.id
          });
        });
      });
    } else {
      // Stop or cancel countdown
      setRecordingState('IDLE'); // Optimistic update
      setStatusMsg(effectiveState === 'COUNTDOWN' ? '>> COUNTDOWN CANCELED' : '>> RECORDING STOPPED');
      chrome.runtime.sendMessage({ type: 'CMD_STOP_TRADE' });
    }
  };

  // 3. Commit Trade to DB
  const handleSubmit = async () => {
    setIsSubmitting(true);
    
    try {
      const now = Date.now();
      const resolvedEntry = entryPrice === '' ? undefined : entryPrice;
      const resolvedExit = exitPrice === '' ? undefined : exitPrice;
      const resolvedPnl = pnl === '' ? undefined : pnl;
      const resolvedWinLoss =
        winLoss ||
        (resolvedPnl !== undefined
          ? resolvedPnl > 0
            ? 'Win'
            : resolvedPnl < 0
              ? 'Loss'
              : 'Breakeven'
          : undefined);
      const newTrade: Trade = {
        id: currentTradeId, // Use the ID we tracked for recording
        createdAt: now,
        date: new Date(now).toISOString().slice(0, 10),
        instrument: instrument ? instrument.toUpperCase() : '',
        side,
        setupTag: setupTag || 'Uncategorized',
        sessionLabel: sessionLabel || 'General',
        entryPrice: resolvedEntry,
        stopLossPrice: stopPrice === '' ? undefined : stopPrice,
        stopLossReason: stopReason || undefined,
        exitPrice: resolvedExit,
        pnl: resolvedPnl,
        winLoss: resolvedWinLoss,
        confidenceScore: confidence,
        notes,
        // Link the clip if we just recorded one, or if one was linked in background
        clipId: activeClipId || undefined, 
        clipStatus: activeClipId ? 'ready' : 'none',
      };

      await db.trades.put(newTrade); // Use put to upsert (in case recorder created the entry placeholder)
      
      // Reset
      const nextId = crypto.randomUUID();
      setCurrentTradeId(nextId);
      setActiveClipId(null);
      setClipPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setInstrument('');
      setSide('Long');
      setSetupTag('');
      setSessionLabel('');
      setEntryPrice('');
      setStopPrice('');
      setStopReason('');
      setConfidence(5);
      setExitPrice('');
      setPnl('');
      setWinLoss('');
      setIsPnlManual(false);
      setNotes('');
      setStatusMsg('>> EXECUTION LOGGED');
      
      setTimeout(() => setStatusMsg(''), 3000);
    } catch (error) {
      console.error(error);
      setStatusMsg('!! ERROR SAVING TRADE !!');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 p-4 bg-[var(--bg-gunmetal)] w-full">
      
      {/* 1. RECORDER CONTROL BAR */}
      <div className={`
        flex items-center justify-between p-3 border-2 transition-all rounded-sm
        ${recordingState === 'RECORDING' ? 'border-[var(--border-focus)] bg-[var(--bg-input)]' : 
          recordingState === 'COUNTDOWN' ? 'border-[var(--nav-blue)] bg-[rgba(58,110,165,0.08)]' :
          'border-[var(--border-subtle)] bg-[var(--bg-surface)]'}
      `}>
        <div className="flex flex-col">
          <span className="text-[10px] font-mono-terminal uppercase tracking-[0.12em] text-[var(--text-muted)]">
            RECORDER STATUS
          </span>
          <span className={`text-sm font-semibold font-mono-terminal ${recordingState === 'COUNTDOWN' ? 'text-[var(--nav-blue)]' : 'text-[var(--text-primary)]'}`}>
            {recordingState === 'IDLE' ? 'STANDBY' : recordingState}
          </span>
        </div>

        <button
          onClick={handleRecordToggle}
          className={`
            w-12 h-12 rounded-full flex items-center justify-center border-2 transition-colors
            ${recordingState === 'RECORDING' ? 'bg-[var(--bg-input)] border-[var(--border-focus)]' : 'bg-[var(--accent-primary)] border-[var(--accent-border)]'}
          `}
        >
          {recordingState === 'RECORDING' && <div className="w-4 h-4 bg-[var(--bg-gunmetal)] rounded-sm" />}
        </button>
      </div>

      {recordingState !== 'IDLE' && (
        <div className="text-[10px] font-mono-terminal text-[var(--text-muted)]">
          RECORDING ACTIVE - FIELDS UNLOCK WHEN SAVED.
        </div>
      )}

      {recordingState === 'IDLE' && activeClipId && (
        <div className="text-[10px] font-mono-terminal text-[var(--text-secondary)]">
          CLIP READY - COMPLETE DETAILS AND COMMIT.
        </div>
      )}

      {/* 2. INSTRUMENT & SIDE */}
      <div className="grid grid-cols-2 gap-4">
        <InstrumentSelector value={instrument} onChange={setInstrument} disabled={isRecordingActive} />
        <div className="flex items-end gap-2 h-full pb-[2px]">
           <button
             onClick={() => setSide('Long')}
             disabled={isRecordingActive}
             className={`flex-1 py-2 text-xs font-semibold border transition-colors ${side === 'Long' ? 'bg-[var(--bg-input)] text-[var(--text-primary)] border-[var(--border-focus)]' : 'bg-transparent text-[var(--text-muted)] border-[var(--border-subtle)] hover:border-[var(--border-focus)] hover:text-[var(--text-primary)]'} ${isRecordingActive ? 'opacity-60 cursor-not-allowed' : ''}`}
           >
             LONG
           </button>
           <button
             onClick={() => setSide('Short')}
             disabled={isRecordingActive}
             className={`flex-1 py-2 text-xs font-semibold border transition-colors ${side === 'Short' ? 'bg-[var(--bg-input)] text-[var(--text-primary)] border-[var(--border-focus)]' : 'bg-transparent text-[var(--text-muted)] border-[var(--border-subtle)] hover:border-[var(--border-focus)] hover:text-[var(--text-primary)]'} ${isRecordingActive ? 'opacity-60 cursor-not-allowed' : ''}`}
           >
             SHORT
           </button>
        </div>
      </div>

      {/* 3. RISK & STRATEGY */}
      <TerminalInput
        label="SETUP / STRATEGY"
        value={setupTag}
        onChange={e => setSetupTag(e.target.value)}
        placeholder="e.g. 15m Sweep"
        disabled={isRecordingActive}
      />
      <TerminalInput
        label="SESSION / CONTEXT"
        value={sessionLabel}
        onChange={e => setSessionLabel(e.target.value)}
        placeholder="e.g. NY Open"
        disabled={isRecordingActive}
      />
      <StopLossInput
        price={stopPrice}
        reason={stopReason}
        onPriceChange={setStopPrice}
        onReasonChange={setStopReason}
        disabled={isRecordingActive}
      />
      
      {/* 4. CONFIDENCE */}
      <ConfidenceSelector value={confidence} onChange={setConfidence} disabled={isRecordingActive} />

      {/* 5. OUTCOME */}
      <div className="flex flex-col gap-2">
        <div className="text-[12px] text-[var(--text-secondary)] font-medium uppercase tracking-[0.08em]">
          Outcome
        </div>
        <div className="grid grid-cols-3 gap-3">
          <TerminalInput
            label="Entry"
            type="number"
            value={entryPrice}
            onChange={e => setEntryPrice(e.target.valueAsNumber || '')}
            placeholder="0.00"
            className="font-mono-terminal"
            disabled={isRecordingActive}
          />
          <TerminalInput
            label="Exit"
            type="number"
            value={exitPrice}
            onChange={e => setExitPrice(e.target.valueAsNumber || '')}
            placeholder="0.00"
            className="font-mono-terminal"
            disabled={isRecordingActive}
          />
          <TerminalInput
            label="PnL"
            type="number"
            value={pnl}
            onChange={e => {
              const nextValue = e.target.valueAsNumber;
              if (Number.isNaN(nextValue)) {
                setIsPnlManual(false);
                setPnl('');
                return;
              }
              setIsPnlManual(true);
              setPnl(nextValue);
            }}
            placeholder="0.00"
            className="font-mono-terminal"
            disabled={isRecordingActive}
          />
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setWinLoss('Win')}
            disabled={isRecordingActive}
            className={`flex-1 py-2 text-xs font-semibold border transition-colors ${winLoss === 'Win' ? 'bg-[var(--success-green)] text-[#0b0f14] border-[var(--success-green)]' : 'bg-transparent text-[var(--text-muted)] border-[var(--border-subtle)] hover:border-[var(--success-green)] hover:text-[var(--text-primary)]'} ${isRecordingActive ? 'opacity-60 cursor-not-allowed' : ''}`}
          >
            WIN
          </button>
          <button
            onClick={() => setWinLoss('Breakeven')}
            disabled={isRecordingActive}
            className={`flex-1 py-2 text-xs font-semibold border transition-colors ${winLoss === 'Breakeven' ? 'bg-[var(--bg-input)] text-[var(--text-primary)] border-[var(--border-focus)]' : 'bg-transparent text-[var(--text-muted)] border-[var(--border-subtle)] hover:border-[var(--border-focus)] hover:text-[var(--text-primary)]'} ${isRecordingActive ? 'opacity-60 cursor-not-allowed' : ''}`}
          >
            BE
          </button>
          <button
            onClick={() => setWinLoss('Loss')}
            disabled={isRecordingActive}
            className={`flex-1 py-2 text-xs font-semibold border transition-colors ${winLoss === 'Loss' ? 'bg-[var(--danger-red)] text-[#0b0f14] border-[var(--danger-red)]' : 'bg-transparent text-[var(--text-muted)] border-[var(--border-subtle)] hover:border-[var(--danger-red)] hover:text-[var(--text-primary)]'} ${isRecordingActive ? 'opacity-60 cursor-not-allowed' : ''}`}
          >
            LOSS
          </button>
        </div>
      </div>

      {/* 5. NOTES */}
      <TerminalInput
        label="EXECUTION NOTES"
        value={notes}
        onChange={e => setNotes(e.target.value)}
        placeholder="Context..."
        disabled={isRecordingActive}
      />

      {clipPreviewUrl && (
        <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
          <div className="text-[10px] font-mono-terminal text-[var(--text-muted)] uppercase tracking-[0.12em] mb-2">
            Clip Preview
          </div>
          <video src={clipPreviewUrl} controls className="w-full max-h-48" />
        </div>
      )}

      {/* 6. SUBMIT */}
      <TerminalButton 
        onClick={handleSubmit} 
        disabled={isSubmitting || recordingState !== 'IDLE'} // Disable commit while recording
        className="mt-2 w-full py-3 text-sm"
      >
        {isSubmitting ? 'SAVING...' : activeClipId ? 'COMMIT LOG (+CLIP)' : 'COMMIT LOG ONLY'}
      </TerminalButton>

      {statusMsg && (
        <div className="text-center text-[10px] font-mono-terminal text-[var(--text-secondary)]">
          {statusMsg}
        </div>
      )}
    </div>
  );
};



