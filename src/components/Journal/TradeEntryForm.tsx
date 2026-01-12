import React, { useState, useEffect } from 'react';
import { db, Trade } from '../../storage/db';
import { InstrumentSelector } from './InstrumentSelector';
import { StopLossInput } from './StopLossInput';
import { ConfidenceSelector } from './ConfidenceSelector';
import { TerminalInput } from '../ui/TerminalInput';
import { TerminalButton } from '../ui/TerminalButton';

export const TradeEntryForm: React.FC = () => {
  // --- Form Data ---
  const [instrument, setInstrument] = useState('');
  const [side, setSide] = useState<'Long' | 'Short'>('Long');
  const [setupTag, setSetupTag] = useState('');
  const [sessionLabel, setSessionLabel] = useState('');
  const [stopPrice, setStopPrice] = useState<number | ''>('');
  const [stopReason, setStopReason] = useState('');
  const [confidence, setConfidence] = useState(5);
  const [notes, setNotes] = useState('');

  // --- Recorder State ---
  const [recordingState, setRecordingState] = useState<'IDLE' | 'COUNTDOWN' | 'RECORDING'>('IDLE');
  const [activeClipId, setActiveClipId] = useState<string | null>(null);
  const [currentTradeId, setCurrentTradeId] = useState<string>(crypto.randomUUID());

  // --- UI State ---
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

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
    };
    chrome.runtime.onMessage.addListener(handleMessage);
    return () => chrome.runtime.onMessage.removeListener(handleMessage);
  }, []);

  // 2. Toggle Recording
  const handleRecordToggle = async () => {
    if (recordingState === 'IDLE') {
      // Start
      const tradeId = currentTradeId;
      if (!instrument) {
        setStatusMsg('>> RECORDING WITHOUT INSTRUMENT (FILL LATER)');
      }
      setRecordingState('COUNTDOWN');
      try {
        const placeholderTrade: Trade = {
          id: tradeId,
          createdAt: Date.now(),
          instrument: instrument.trim() ? instrument.toUpperCase() : 'UNASSIGNED',
          side,
          setupTag: setupTag || 'Uncategorized',
          sessionLabel: sessionLabel || 'General',
          stopLossPrice: stopPrice === '' ? undefined : stopPrice,
          stopLossReason: stopReason || undefined,
          confidenceScore: confidence,
          notes,
          clipStatus: 'recording'
        };
        await db.trades.put(placeholderTrade);
      } catch (error) {
        console.error(error);
        setStatusMsg('!! ERROR CREATING TRADE SHELL !!');
      }
      chrome.runtime.sendMessage({ 
        type: 'CMD_START_TRADE', 
        tradeId: tradeId 
      });
    } else if (recordingState === 'RECORDING') {
      // Stop
      setRecordingState('IDLE'); // Optimistic update
      chrome.runtime.sendMessage({ type: 'CMD_STOP_TRADE' });
    }
  };

  // 3. Commit Trade to DB
  const handleSubmit = async () => {
    if (!instrument || !stopReason) {
      setStatusMsg('MISSING: INSTRUMENT OR STOP REASON');
      return;
    }

    setIsSubmitting(true);
    
    try {
      const existingTrade = await db.trades.get(currentTradeId);
      const newTrade: Trade = {
        id: currentTradeId, // Use the ID we tracked for recording
        createdAt: existingTrade?.createdAt ?? Date.now(),
        instrument: instrument.trim() ? instrument.toUpperCase() : (existingTrade?.instrument || 'UNASSIGNED'),
        side,
        setupTag: setupTag || existingTrade?.setupTag || 'Uncategorized',
        sessionLabel: sessionLabel || existingTrade?.sessionLabel || 'General',
        stopLossPrice: stopPrice === '' ? undefined : stopPrice,
        stopLossReason: stopReason,
        confidenceScore: confidence,
        notes,
        // Link the clip if we just recorded one, or if one was linked in background
        clipId: activeClipId || existingTrade?.clipId || undefined, 
        clipStatus: activeClipId ? 'ready' : existingTrade?.clipStatus || 'none',
      };

      await db.trades.put(newTrade); // Use put to upsert (in case recorder created the entry placeholder)
      
      // Reset
      const nextId = crypto.randomUUID();
      setCurrentTradeId(nextId);
      setActiveClipId(null);
      setInstrument('');
      setStopPrice('');
      setStopReason('');
      setConfidence(5);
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
        ${recordingState === 'RECORDING' ? 'border-[var(--danger-red)] bg-red-900/20' : 
          recordingState === 'COUNTDOWN' ? 'border-[var(--accent-primary)] bg-amber-900/20' :
          'border-[var(--border-subtle)] bg-[var(--bg-surface)]'}
      `}>
        <div className="flex flex-col">
          <span className="text-[10px] font-mono-terminal uppercase text-[var(--text-muted)]">
            RECORDER STATUS
          </span>
          <span className={`text-sm font-bold font-mono-terminal ${recordingState === 'RECORDING' ? 'text-[var(--danger-red)] animate-pulse' : 'text-[var(--text-primary)]'}`}>
            {recordingState === 'IDLE' ? 'STANDBY' : recordingState}
          </span>
        </div>

        <button
          onClick={handleRecordToggle}
          className={`
            w-12 h-12 rounded-full flex items-center justify-center border-4 transition-all
            ${recordingState === 'RECORDING' 
              ? 'bg-[var(--text-primary)] border-[var(--danger-red)]' 
              : 'bg-[var(--danger-red)] border-[var(--bg-gunmetal)] hover:scale-105 shadow-lg'}
          `}
        >
          {recordingState === 'RECORDING' && <div className="w-4 h-4 bg-[var(--danger-red)] rounded-sm" />}
        </button>
      </div>

      {/* 2. INSTRUMENT & SIDE */}
      <div className="grid grid-cols-2 gap-4">
        <InstrumentSelector value={instrument} onChange={setInstrument} />
        <div className="flex items-end gap-1 h-full pb-[2px]">
           <button onClick={() => setSide('Long')} className={`flex-1 py-2 text-xs font-bold border-b-2 transition-all ${side === 'Long' ? 'border-green-500 text-green-500 bg-green-500/10' : 'border-transparent text-[var(--text-muted)]'}`}>LONG</button>
           <button onClick={() => setSide('Short')} className={`flex-1 py-2 text-xs font-bold border-b-2 transition-all ${side === 'Short' ? 'border-red-500 text-red-500 bg-red-500/10' : 'border-transparent text-[var(--text-muted)]'}`}>SHORT</button>
        </div>
      </div>

      {/* 3. RISK & STRATEGY */}
      <TerminalInput label="SETUP / STRATEGY" value={setupTag} onChange={e => setSetupTag(e.target.value)} placeholder="e.g. 15m Sweep" />
      <StopLossInput price={stopPrice} reason={stopReason} onPriceChange={setStopPrice} onReasonChange={setStopReason} />
      
      {/* 4. CONFIDENCE */}
      <ConfidenceSelector value={confidence} onChange={setConfidence} />

      {/* 5. NOTES */}
      <TerminalInput label="EXECUTION NOTES" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Context..." />

      {/* 6. SUBMIT */}
      <TerminalButton 
        onClick={handleSubmit} 
        disabled={isSubmitting || recordingState !== 'IDLE'} // Disable commit while recording
        className="mt-2 w-full py-3 text-sm"
      >
        {isSubmitting ? 'SAVING...' : activeClipId ? 'COMMIT LOG (+CLIP)' : 'COMMIT LOG ONLY'}
      </TerminalButton>

      {statusMsg && (
        <div className="text-center text-[10px] font-mono-terminal text-[var(--accent-primary)]">
          {statusMsg}
        </div>
      )}
    </div>
  );
};
