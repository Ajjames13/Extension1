import React, { useState, useEffect, useRef } from 'react';
import { db, Trade } from '../../storage/db';
import { saveTradeRecord, updateTradeRecord } from '../../storage/tradeStore';
import { subscribeTradeEvents } from '../../shared/tradeSync';
import { InstrumentSelector } from './InstrumentSelector';
import { StopLossInput } from './StopLossInput';
import { ConfidenceSelector } from './ConfidenceSelector';
import { TerminalInput } from '../ui/TerminalInput';
import { TerminalButton } from '../ui/TerminalButton';
import { FUTURES_INFO } from '../../shared/futuresinfo';

interface TradeEntryFormProps {
  onBanner?: (level: 'info' | 'success' | 'warn' | 'error', message: string) => void;
  onReadyStateChange?: (ready: boolean) => void;
  onMediaStateChange?: (mediaState: 'none' | 'temp' | 'library_raw' | 'export_ready' | 'expired') => void;
  checklistReady?: boolean;
  checklistSelection?: Set<number>;
}

export const TradeEntryForm: React.FC<TradeEntryFormProps> = ({
  onBanner,
  onReadyStateChange,
  onMediaStateChange,
  checklistReady = false,
  checklistSelection
}) => {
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
  const [recordingState, setRecordingState] = useState<'IDLE' | 'ARMING' | 'RECORDING' | 'STOPPING' | 'TEMP_SAVED'>('IDLE');
  const [activeTempKey, setActiveTempKey] = useState<string | null>(null);
  const [currentTradeId, setCurrentTradeId] = useState<string>(crypto.randomUUID());

  // --- UI State ---
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const isRecordingActive = ['ARMING', 'RECORDING', 'STOPPING'].includes(recordingState);
  const [startPending, setStartPending] = useState(false);
  const [clipPreviewUrl, setClipPreviewUrl] = useState<string | null>(null);
  const pendingDraftRef = useRef<Partial<Trade>>({});
  const draftTimerRef = useRef<number | null>(null);
  const recorderLabel =
    recordingState === 'IDLE'
      ? 'STANDBY'
      : recordingState === 'TEMP_SAVED'
        ? 'TEMP SAVED'
        : recordingState;

  const fetchRecorderState = () =>
    new Promise<{ state?: 'IDLE' | 'ARMING' | 'RECORDING' | 'STOPPING' | 'TEMP_SAVED'; tradeId?: string | null } | null>((resolve) => {
      chrome.runtime.sendMessage(
        { type: 'CMD_GET_RECORDER_STATE' },
        (response: { state?: 'IDLE' | 'ARMING' | 'RECORDING' | 'STOPPING' | 'TEMP_SAVED'; tradeId?: string | null } | null) => {
        const lastError = chrome.runtime.lastError;
        if (lastError) {
          resolve(null);
          return;
        }
        resolve(response ?? null);
        }
      );
    });

  const isCapturableUrl = (url?: string) => {
    if (!url) return false;
    const restrictedPrefixes = [
      'chrome://',
      'chrome-extension://',
      'chrome-search://',
      'chrome-untrusted://',
      'edge://',
      'devtools://',
      'about:'
    ];
    return !restrictedPrefixes.some((prefix) => url.startsWith(prefix));
  };

  // 1. Listen for Recorder Updates from Service Worker
  useEffect(() => {
    const handleMessage = (msg: any) => {
      if (msg.type === 'RECORDING_STATUS') {
        setRecordingState(msg.state);
      }
      if (msg.type === 'RECORDING_SAVED') {
        setActiveTempKey(msg.tempMediaKey || null);
        setRecordingState('TEMP_SAVED');
        setStatusMsg('>> TEMP MEDIA CAPTURED');
        onBanner?.('warn', 'TEMP media is not persistent. Export to preserve.');
      }
      if (msg.type === 'RECORDER_ERROR') {
        setRecordingState('IDLE');
        const detail = msg.error ? ` ${msg.error}` : '';
        setStatusMsg(`!! RECORDER ERROR.${detail}`);
        onBanner?.('error', `Recorder error${detail}`);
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
    return () => {
      if (draftTimerRef.current) {
        window.clearTimeout(draftTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    if (!activeTempKey) {
      setClipPreviewUrl(null);
      onMediaStateChange?.('none');
      return () => {
        isMounted = false;
      };
    }
    db.tempMedia.get(activeTempKey).then((tempMedia) => {
      if (!isMounted) return;
      if (!tempMedia) {
        setClipPreviewUrl(null);
        onMediaStateChange?.('expired');
        setStatusMsg('!! TEMP MEDIA EXPIRED');
        onBanner?.('warn', 'TEMP media missing. Export required to preserve in future.');
        updateTradeRecord(currentTradeId, { media_state: 'expired' }, 'MEDIA_UPDATED');
        return;
      }
      const url = URL.createObjectURL(tempMedia.blob);
      setClipPreviewUrl(url);
      onMediaStateChange?.('temp');
    });
    return () => {
      isMounted = false;
      setClipPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    };
  }, [activeTempKey, currentTradeId, onMediaStateChange, onBanner]);

  useEffect(() => {
    const unsubscribe = subscribeTradeEvents((event) => {
      if (event.type !== 'TRADE_UPDATED' && event.type !== 'MEDIA_UPDATED') return;
      if (event.tradeId !== currentTradeId) return;
      db.trades.get(currentTradeId).then((record) => {
        if (!record) return;
        if (record.media_state === 'export_ready') {
          resetTradeForm();
          return;
        }
        setInstrument(record.instrument || '');
        setSide(record.side || 'Long');
        setSetupTag(record.setupTag || '');
        setSessionLabel(record.sessionLabel || '');
        setEntryPrice(record.entryPrice ?? '');
        setStopPrice(record.stopLossPrice ?? '');
        setStopReason(record.stopLossReason || '');
        setExitPrice(record.exitPrice ?? '');
        setPnl(record.pnl ?? '');
        setWinLoss(record.winLoss ?? '');
        setConfidence(record.confidenceScore ?? 5);
        setNotes(record.notes || '');
        setIsPnlManual(record.pnl !== undefined);
        setActiveTempKey(record.temp_media_key ?? null);
      });
    });
    return unsubscribe;
  }, [currentTradeId]);

  useEffect(() => {
    if (!checklistSelection) return;
    const ids = Array.from(checklistSelection);
    db.checklist.orderBy('order').toArray().then((items) => {
      const snapshotItems = items
        .filter((item) => item.id !== undefined)
        .map((item) => ({
          id: item.id as number,
          label: item.text,
          checked: ids.includes(item.id as number)
        }));
      const requiredIds = items
        .filter((item) => item.isActive !== false && item.id !== undefined)
        .map((item) => item.id as number);
      const complete = requiredIds.length > 0 && requiredIds.every((id) => ids.includes(id));
      updateTradeRecord(currentTradeId, {
        checklist: { items: snapshotItems, complete }
      });
    });
  }, [checklistSelection, currentTradeId]);

  const flushDraftUpdates = () => {
    if (draftTimerRef.current) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    const pending = pendingDraftRef.current;
    if (Object.keys(pending).length === 0) return;
    pendingDraftRef.current = {};
    updateTradeRecord(currentTradeId, pending);
  };

  const scheduleDraftUpdate = (changes: Partial<Trade>) => {
    pendingDraftRef.current = { ...pendingDraftRef.current, ...changes };
    if (draftTimerRef.current) {
      window.clearTimeout(draftTimerRef.current);
    }
    draftTimerRef.current = window.setTimeout(() => {
      flushDraftUpdates();
    }, 500);
  };

  useEffect(() => {
    if (isPnlManual) return;
    if (!instrument || entryPrice === '' || exitPrice === '') {
      setPnl('');
      scheduleDraftUpdate({ pnl: undefined });
      return;
    }
    const contract = FUTURES_INFO[instrument.toUpperCase()];
    if (!contract) return;
    const rawTicks = (exitPrice - entryPrice) / contract.tickSize;
    const directionalTicks = side === 'Short' ? -rawTicks : rawTicks;
    const calculated = directionalTicks * contract.tickValue;
    setPnl(Number(calculated.toFixed(2)));
    scheduleDraftUpdate({ pnl: Number(calculated.toFixed(2)) });
  }, [instrument, entryPrice, exitPrice, side, isPnlManual]);

  const requiredFieldsFilled = instrument.trim().length > 0 && setupTag.trim().length > 0;
  const isCommitReady = requiredFieldsFilled && checklistReady;

  useEffect(() => {
    onReadyStateChange?.(isCommitReady);
  }, [isCommitReady, onReadyStateChange]);

  const handleInstrumentChange = (value: string) => {
    const next = value.toUpperCase();
    setInstrument(next);
    scheduleDraftUpdate({ instrument: next });
  };

  const handleSetupChange = (value: string) => {
    setSetupTag(value);
    scheduleDraftUpdate({ setupTag: value });
  };

  const handleSessionChange = (value: string) => {
    setSessionLabel(value);
    scheduleDraftUpdate({ sessionLabel: value });
  };

  const handleEntryChange = (value: number | '') => {
    setEntryPrice(value);
    scheduleDraftUpdate({ entryPrice: value === '' ? undefined : value });
  };

  const handleExitChange = (value: number | '') => {
    setExitPrice(value);
    scheduleDraftUpdate({ exitPrice: value === '' ? undefined : value });
  };

  const handleStopPriceChange = (value: number | '') => {
    setStopPrice(value);
    scheduleDraftUpdate({ stopLossPrice: value === '' ? undefined : value });
  };

  const handleStopReasonChange = (value: string) => {
    setStopReason(value);
    scheduleDraftUpdate({ stopLossReason: value || undefined });
  };

  const handleNotesChange = (value: string) => {
    setNotes(value);
    scheduleDraftUpdate({ notes: value });
  };

  const handlePnlChange = (value: number | '') => {
    setPnl(value);
    scheduleDraftUpdate({ pnl: value === '' ? undefined : value });
  };

  const resetTradeForm = (message?: string) => {
    if (draftTimerRef.current) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    pendingDraftRef.current = {};
    const nextId = crypto.randomUUID();
    setCurrentTradeId(nextId);
    setStartPending(false);
    setActiveTempKey(null);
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
    setStatusMsg(message || '');
    onMediaStateChange?.('none');
    if (message) {
      setTimeout(() => setStatusMsg(''), 3000);
    }
  };

  const createTradeShell = async (
    tradeId: string,
    snapshot: {
      instrument: string;
      setupTag: string;
      sessionLabel: string;
      side: 'Long' | 'Short';
      stopPrice: number | '';
      stopReason: string;
      confidence: number;
      notes: string;
    }
  ) => {
    const existing = await db.trades.get(tradeId);
    const shell: Partial<Trade> = {
      clipStatus: 'recording',
      side: snapshot.side,
      confidenceScore: snapshot.confidence
    };

    if (!existing) {
      const createdAt = Date.now();
      shell.createdAt = createdAt;
      shell.date = new Date(createdAt).toISOString().slice(0, 10);
      if (!snapshot.instrument.trim()) {
        shell.instrument = 'UNASSIGNED';
      }
    }

    if (snapshot.instrument.trim()) {
      shell.instrument = snapshot.instrument.toUpperCase();
    }
    if (snapshot.setupTag.trim()) {
      shell.setupTag = snapshot.setupTag;
    }
    if (snapshot.sessionLabel.trim()) {
      shell.sessionLabel = snapshot.sessionLabel;
    }
    if (snapshot.stopPrice !== '') {
      shell.stopLossPrice = snapshot.stopPrice;
    }
    if (snapshot.stopReason.trim()) {
      shell.stopLossReason = snapshot.stopReason;
    }
    if (snapshot.notes.trim()) {
      shell.notes = snapshot.notes;
    }

    await updateTradeRecord(tradeId, shell);
  };

  // 2. Toggle Recording
  const handleRecordToggle = async () => {
    const response = await fetchRecorderState();
    const effectiveState = response?.state ?? recordingState;
    if (startPending) {
      return;
    }

    if (effectiveState === 'IDLE' || effectiveState === 'TEMP_SAVED') {
      // Start
      const tradeId = currentTradeId;
      const snapshot = {
        instrument,
        setupTag,
        sessionLabel,
        side,
        stopPrice,
        stopReason,
        confidence,
        notes
      };
      setStatusMsg('');
      setActiveTempKey(null);
      onMediaStateChange?.('none');
      setStartPending(true);
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs: Array<{ id?: number; url?: string }>) => {
        const activeTab = tabs[0];
        if (!activeTab?.id) {
          setStartPending(false);
          setStatusMsg('!! NO ACTIVE TAB FOUND !!');
          onBanner?.('error', 'No active tab found for recording.');
          return;
        }
        if (!isCapturableUrl(activeTab.url)) {
          setStartPending(false);
          setStatusMsg('!! TAB NOT CAPTURABLE !!');
          onBanner?.('error', 'Cannot record this tab. Open a normal http/https page.');
          return;
        }
        const tabId = activeTab.id;
        chrome.tabCapture.getMediaStreamId({ targetTabId: tabId }, (streamId: string) => {
          const lastError = chrome.runtime.lastError;
          if (lastError) {
            setStartPending(false);
            setRecordingState('IDLE');
            const message = lastError.message || 'Capture error';
            setStatusMsg(`!! CAPTURE ERROR: ${message.toUpperCase()} !!`);
            onBanner?.('error', `Capture error: ${message}`);
            return;
          }
          if (!streamId) {
            setStartPending(false);
            setRecordingState('IDLE');
            setStatusMsg('!! CAPTURE PERMISSION DENIED !!');
            onBanner?.('error', 'Capture permission denied.');
            return;
          }
          setStartPending(false);
          setRecordingState('ARMING');
          if (!snapshot.instrument.trim()) {
            setStatusMsg('>> RECORDING WITHOUT INSTRUMENT (FILL LATER)');
          }
          void (async () => {
            try {
              await createTradeShell(tradeId, snapshot);
            } catch (error) {
              console.error(error);
              setStatusMsg('!! ERROR CREATING TRADE SHELL !!');
            }
            chrome.runtime.sendMessage({ 
              type: 'CMD_START_TRADE', 
              tradeId,
              streamId,
              tabId
            });
          })();
        });
      });
    } else if (effectiveState === 'ARMING' || effectiveState === 'RECORDING') {
      // Cancel arming or stop recording
      setStatusMsg(effectiveState === 'ARMING' ? '>> ARMING CANCELED' : '>> STOPPING');
      console.log('[RECORDER]', 'stop_command_sent', {
        tradeId: currentTradeId,
        state: effectiveState
      });
      chrome.runtime.sendMessage({ type: 'CMD_STOP_TRADE', tradeId: currentTradeId });
    }
  };

  // 3. Commit Trade to DB
  const handleSubmit = async () => {
    setIsSubmitting(true);
    
    try {
      if (draftTimerRef.current) {
        window.clearTimeout(draftTimerRef.current);
        draftTimerRef.current = null;
      }
      pendingDraftRef.current = {};
      const now = Date.now();
      const existing = await db.trades.get(currentTradeId);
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
      const hasOutcome =
        resolvedWinLoss !== undefined || resolvedPnl !== undefined || resolvedExit !== undefined;
      const createdAt = existing?.createdAt ?? now;
      const resolvedTempKey = activeTempKey ?? existing?.temp_media_key;
      const resolvedMediaState = resolvedTempKey ? 'temp' : existing?.media_state ?? 'none';
      const resolvedClipStatus = resolvedTempKey ? 'ready' : existing?.clipStatus ?? 'none';
      const newTrade: Trade = {
        ...(existing ?? {}),
        id: currentTradeId, // Use the ID we tracked for recording
        createdAt,
        date: existing?.date ?? new Date(createdAt).toISOString().slice(0, 10),
        instrument: instrument.trim() ? instrument.toUpperCase() : (existing?.instrument || ''),
        side,
        setupTag: setupTag || existing?.setupTag || 'Uncategorized',
        sessionLabel: sessionLabel || existing?.sessionLabel || 'General',
        entryPrice: resolvedEntry,
        stopLossPrice: stopPrice === '' ? undefined : stopPrice,
        stopLossReason: stopReason || undefined,
        exitPrice: resolvedExit,
        pnl: resolvedPnl,
        winLoss: resolvedWinLoss,
        confidenceScore: confidence,
        notes,
        committedAt: existing?.committedAt ?? now,
        outcomeUpdatedAt: hasOutcome ? now : existing?.outcomeUpdatedAt,
        commit_state: 'committed',
        clipId: existing?.clipId,
        clipStatus: resolvedClipStatus,
        media_state: resolvedMediaState,
        temp_media_key: resolvedTempKey || undefined
      };

      await saveTradeRecord(newTrade, 'TRADE_UPDATED');
      
      // Reset
      resetTradeForm('>> EXECUTION LOGGED');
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
          recordingState === 'ARMING' ? 'border-[var(--nav-blue)] bg-[rgba(58,110,165,0.08)]' :
          'border-[var(--border-subtle)] bg-[var(--bg-surface)]'}
      `}>
        <div className="flex flex-col">
          <span className="text-[10px] font-mono-terminal uppercase tracking-[0.12em] text-[var(--text-muted)]">
            RECORDER STATUS
          </span>
          <span className={`text-sm font-semibold font-mono-terminal ${recordingState === 'ARMING' ? 'text-[var(--nav-blue)]' : 'text-[var(--text-primary)]'}`}>
            {recorderLabel}
          </span>
        </div>

        <button
          onClick={handleRecordToggle}
          disabled={recordingState === 'STOPPING' || startPending}
          className={`
            w-12 h-12 rounded-full flex items-center justify-center border-2 transition-colors
            ${recordingState === 'RECORDING' ? 'bg-[var(--bg-input)] border-[var(--border-focus)]' : 'bg-[var(--accent-primary)] border-[var(--accent-border)]'}
            disabled:opacity-60 disabled:cursor-not-allowed
          `}
        >
          {recordingState === 'RECORDING' && <div className="w-4 h-4 bg-[var(--bg-gunmetal)] rounded-sm" />}
        </button>
      </div>

      {recordingState === 'ARMING' && (
        <div className="text-[10px] font-mono-terminal text-[var(--text-muted)]">
          ARMING - CLICK TO CANCEL.
        </div>
      )}

      {recordingState === 'RECORDING' && (
        <div className="text-[10px] font-mono-terminal text-[var(--text-muted)]">
          RECORDING - STOP WHEN READY.
        </div>
      )}

      {recordingState === 'STOPPING' && (
        <div className="text-[10px] font-mono-terminal text-[var(--text-muted)]">
          STOPPING - SAVING TEMP MEDIA.
        </div>
      )}

      {(recordingState === 'TEMP_SAVED' || recordingState === 'IDLE') && activeTempKey && (
        <div className="text-[10px] font-mono-terminal text-[var(--text-secondary)]">
          TEMP READY - COMPLETE DETAILS AND COMMIT.
        </div>
      )}

      {/* 2. INSTRUMENT & SIDE */}
      <div className="grid grid-cols-2 gap-4">
        <InstrumentSelector
          value={instrument}
          onChange={handleInstrumentChange}
          onBlur={flushDraftUpdates}
          disabled={isRecordingActive}
        />
        <div className="flex items-end gap-2 h-full pb-[2px]">
           <button
             onClick={() => {
               setSide('Long');
               updateTradeRecord(currentTradeId, { side: 'Long' });
             }}
             disabled={isRecordingActive}
             className={`flex-1 py-2 text-xs font-semibold border transition-colors ${side === 'Long' ? 'bg-[var(--bg-input)] text-[var(--text-primary)] border-[var(--border-focus)]' : 'bg-transparent text-[var(--text-muted)] border-[var(--border-subtle)] hover:border-[var(--border-focus)] hover:text-[var(--text-primary)]'} ${isRecordingActive ? 'opacity-60 cursor-not-allowed' : ''}`}
           >
             LONG
           </button>
           <button
             onClick={() => {
               setSide('Short');
               updateTradeRecord(currentTradeId, { side: 'Short' });
             }}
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
        onChange={e => handleSetupChange(e.target.value)}
        onBlur={flushDraftUpdates}
        placeholder="e.g. 15m Sweep"
        disabled={isRecordingActive}
      />
      <TerminalInput
        label="SESSION / CONTEXT"
        value={sessionLabel}
        onChange={e => handleSessionChange(e.target.value)}
        onBlur={flushDraftUpdates}
        placeholder="e.g. NY Open"
        disabled={isRecordingActive}
      />
      <StopLossInput
        price={stopPrice}
        reason={stopReason}
        onPriceChange={handleStopPriceChange}
        onReasonChange={handleStopReasonChange}
        onBlur={flushDraftUpdates}
        disabled={isRecordingActive}
      />
      
      {/* 4. CONFIDENCE */}
      <ConfidenceSelector
        value={confidence}
        onChange={(value) => {
          setConfidence(value);
          updateTradeRecord(currentTradeId, { confidenceScore: value });
        }}
        disabled={isRecordingActive}
      />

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
            onChange={e => handleEntryChange(e.target.valueAsNumber || '')}
            onBlur={flushDraftUpdates}
            placeholder="0.00"
            className="font-mono-terminal"
            disabled={isRecordingActive}
          />
          <TerminalInput
            label="Exit"
            type="number"
            value={exitPrice}
            onChange={e => handleExitChange(e.target.valueAsNumber || '')}
            onBlur={flushDraftUpdates}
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
                handlePnlChange('');
                return;
              }
              setIsPnlManual(true);
              handlePnlChange(nextValue);
            }}
            onBlur={flushDraftUpdates}
            placeholder="0.00"
            className="font-mono-terminal"
            disabled={isRecordingActive}
          />
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => {
              setWinLoss('Win');
              updateTradeRecord(currentTradeId, { winLoss: 'Win' });
            }}
            disabled={isRecordingActive}
            className={`flex-1 py-2 text-xs font-semibold border transition-colors ${winLoss === 'Win' ? 'bg-[var(--success-green)] text-[#0b0f14] border-[var(--success-green)]' : 'bg-transparent text-[var(--text-muted)] border-[var(--border-subtle)] hover:border-[var(--success-green)] hover:text-[var(--text-primary)]'} ${isRecordingActive ? 'opacity-60 cursor-not-allowed' : ''}`}
          >
            WIN
          </button>
          <button
            onClick={() => {
              setWinLoss('Breakeven');
              updateTradeRecord(currentTradeId, { winLoss: 'Breakeven' });
            }}
            disabled={isRecordingActive}
            className={`flex-1 py-2 text-xs font-semibold border transition-colors ${winLoss === 'Breakeven' ? 'bg-[var(--bg-input)] text-[var(--text-primary)] border-[var(--border-focus)]' : 'bg-transparent text-[var(--text-muted)] border-[var(--border-subtle)] hover:border-[var(--border-focus)] hover:text-[var(--text-primary)]'} ${isRecordingActive ? 'opacity-60 cursor-not-allowed' : ''}`}
          >
            BE
          </button>
          <button
            onClick={() => {
              setWinLoss('Loss');
              updateTradeRecord(currentTradeId, { winLoss: 'Loss' });
            }}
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
        onChange={e => handleNotesChange(e.target.value)}
        onBlur={flushDraftUpdates}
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
        disabled={isSubmitting || isRecordingActive || !isCommitReady}
        className="mt-2 w-full py-3 text-sm"
      >
        {isSubmitting ? 'SAVING...' : activeTempKey ? 'COMMIT LOG (+MEDIA)' : 'COMMIT LOG ONLY'}
      </TerminalButton>

      {statusMsg && (
        <div className="text-center text-[10px] font-mono-terminal text-[var(--text-secondary)]">
          {statusMsg}
        </div>
      )}
    </div>
  );
};
