import React, { useEffect, useMemo, useRef, useState } from 'react';
import { db, Trade } from '../../storage/db';
import { updateTradeRecord } from '../../storage/tradeStore';
import { TerminalButton } from '../ui/TerminalButton';

interface DayDetailProps {
  dateStr: string;
  trades: Trade[];
  onClose: () => void;
}

export const DayDetail: React.FC<DayDetailProps> = ({ dateStr, trades, onClose }) => {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewTradeId, setPreviewTradeId] = useState<string | null>(null);
  const [editingTradeId, setEditingTradeId] = useState<string | null>(null);
  const backfilledSidesRef = useRef<Set<string>>(new Set());
  const [outcomeDraft, setOutcomeDraft] = useState({
    exitPrice: "",
    pnl: "",
    winLoss: ""
  });
  const [savingOutcome, setSavingOutcome] = useState(false);

  const openEditor = (tradeId: string) => {
    // Open editor.html in a new tab with the trade ID
    const url = chrome.runtime.getURL(`editor.html?tradeId=${tradeId}`);
    window.open(url, '_blank');
  };

  const resolveMediaState = (trade: Trade) => {
    if (trade.media_state) return trade.media_state;
    if (trade.clipId) return 'library_raw';
    return 'none';
  };

  const formatTime = (timestamp?: number) => {
    if (!timestamp) return '--:--';
    return new Date(timestamp).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const formatMediaLabel = (state: string) => {
    if (state === 'library_raw') return 'RAW';
    if (state === 'export_ready') return 'EXPORT READY';
    return state.toUpperCase();
  };

  const sortedTrades = useMemo(() => {
    return [...trades].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [trades]);

  const previewTrade = useMemo(() => {
    if (!previewTradeId) return null;
    return sortedTrades.find((trade) => trade.id === previewTradeId) ?? null;
  }, [previewTradeId, sortedTrades]);

  const clearPreview = () => {
    setPreviewTradeId(null);
    setPreviewLoading(false);
    setPreviewError(null);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  };

  const loadPreview = async (trade: Trade) => {
    clearPreview();
    setPreviewTradeId(trade.id);
    setPreviewLoading(true);
    const mediaState = resolveMediaState(trade);

    try {
      if (mediaState === 'temp') {
        if (!trade.temp_media_key) {
          setPreviewError('TEMP media missing.');
          await updateTradeRecord(
            trade.id,
            { media_state: 'expired', temp_media_key: undefined },
            'MEDIA_UPDATED'
          );
          return;
        }
        const tempMedia = await db.tempMedia.get(trade.temp_media_key);
        if (!tempMedia) {
          setPreviewError('TEMP media missing.');
          await updateTradeRecord(
            trade.id,
            { media_state: 'expired', temp_media_key: undefined },
            'MEDIA_UPDATED'
          );
          return;
        }
        const url = URL.createObjectURL(tempMedia.blob);
        setPreviewUrl(url);
        return;
      }

      if (mediaState === 'library_raw') {
        if (trade.clipId) {
          const clip = await db.clips.get(trade.clipId);
          if (clip?.blob) {
            const url = URL.createObjectURL(clip.blob);
            setPreviewUrl(url);
            return;
          }
        }
        if (trade.library_paths?.raw && isPreviewableUrl(trade.library_paths.raw)) {
          setPreviewUrl(trade.library_paths.raw);
          return;
        }
        setPreviewError('Raw media not available.');
        return;
      }

      if (mediaState === 'export_ready') {
        if (trade.library_paths?.export && isPreviewableUrl(trade.library_paths.export)) {
          setPreviewUrl(trade.library_paths.export);
          return;
        }
        setPreviewError('Export media not available.');
        return;
      }

      if (mediaState === 'expired') {
        setPreviewError('Media expired.');
        return;
      }

      setPreviewError('No media available.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const isPreviewableUrl = (url: string) => {
    return url.startsWith('blob:') || url.startsWith('data:') || url.startsWith('chrome-extension://');
  };

  const openOutcomeEditor = (trade: Trade) => {
    setEditingTradeId(trade.id);
    setOutcomeDraft({
      exitPrice: trade.exitPrice !== undefined ? String(trade.exitPrice) : "",
      pnl: trade.pnl !== undefined ? String(trade.pnl) : "",
      winLoss: trade.winLoss || ""
    });
  };

  const closeOutcomeEditor = () => {
    setEditingTradeId(null);
  };

  const parseNumberInput = (value: string) => {
    if (value.trim() === "") return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  };

  const saveOutcome = async (tradeId: string) => {
    setSavingOutcome(true);
    const nextExit = parseNumberInput(outcomeDraft.exitPrice);
    const nextPnl = parseNumberInput(outcomeDraft.pnl);
    const nextWinLoss = outcomeDraft.winLoss
      ? (outcomeDraft.winLoss as Trade["winLoss"])
      : undefined;
    await updateTradeRecord(tradeId, {
      exitPrice: nextExit,
      pnl: nextPnl,
      winLoss: nextWinLoss,
      outcomeUpdatedAt: Date.now()
    });
    setSavingOutcome(false);
    closeOutcomeEditor();
  };

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    const missingSides = trades.filter((trade) => !trade.side);
    if (missingSides.length === 0) return;
    const toBackfill = missingSides.filter((trade) => !backfilledSidesRef.current.has(trade.id));
    if (toBackfill.length === 0) return;
    toBackfill.forEach((trade) => backfilledSidesRef.current.add(trade.id));
    console.warn(
      '[DayDetail] Missing side for trades. Defaulting to Long:',
      toBackfill.map((trade) => trade.id)
    );
    void Promise.all(
      toBackfill.map((trade) => updateTradeRecord(trade.id, { side: 'Long' }))
    );
  }, [trades]);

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
          {(previewLoading || previewUrl || previewError) && (
            <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
              <div className="flex justify-between items-center mb-2">
                <span className="text-[10px] font-mono-terminal uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                  PREVIEW{previewTrade ? ` // ${previewTrade.instrument || 'TRADE'}` : ''}
                </span>
                <button
                  onClick={clearPreview}
                  className="text-[10px] font-mono-terminal text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  [CLOSE]
                </button>
              </div>
              {previewLoading && (
                <div className="text-xs text-[var(--text-muted)] font-mono-terminal">
                  LOADING MEDIA...
                </div>
              )}
              {previewError && !previewLoading && (
                <div className="text-xs text-[var(--danger-red)] font-mono-terminal">
                  {previewError}
                </div>
              )}
              {previewUrl && !previewLoading && (
                <video src={previewUrl} controls className="w-full max-h-64" />
              )}
            </div>
          )}

          {sortedTrades.length === 0 ? (
            <div className="text-center text-[var(--text-muted)] py-10 font-mono-terminal">
              NO ACTIVITY RECORDED
            </div>
          ) : (
            sortedTrades.map((trade) => {
              const mediaState = resolveMediaState(trade);
              const canPreview = ['temp', 'library_raw', 'export_ready'].includes(mediaState);
              const canExport = ['temp', 'library_raw'].includes(mediaState);
              const timeLabel = formatTime(trade.createdAt);
              const sideLabel = trade.side ? trade.side.toUpperCase() : 'UNKNOWN';
              const isSideMissing = !trade.side;

              return (
                <div key={trade.id} className="p-4 border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--text-secondary)] transition-colors group">
                  <div className="flex justify-between mb-2">
                     <div className="flex gap-2 items-center">
                       <span
                         className={`text-[10px] font-semibold uppercase tracking-[0.08em] px-2 py-0.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] ${
                           isSideMissing ? 'text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                         }`}
                         title={isSideMissing ? 'Side missing' : undefined}
                       >
                          {sideLabel}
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
                  
                  <div className="flex justify-between items-end mt-2 pt-2 border-t border-[var(--border-subtle)]">
                     <div className="text-xs text-[var(--text-secondary)] flex flex-col gap-1">
                       <span className="text-[10px] font-mono-terminal uppercase tracking-[0.12em]">
                         {timeLabel} // CONF {trade.confidenceScore ?? '--'}
                       </span>
                       <span>RISK: {trade.stopLossReason || '—'}</span>
                      <span className="text-[10px] font-mono-terminal text-[var(--text-muted)] uppercase tracking-[0.12em]">
                        MEDIA: {formatMediaLabel(mediaState)}
                      </span>
                     </div>
                     
                     <div className="flex gap-2 items-center">
                       <TerminalButton
                         size="sm"
                         variant="secondary"
                         disabled={!canPreview}
                         onClick={() => loadPreview(trade)}
                       >
                         PREVIEW
                       </TerminalButton>
                       <TerminalButton
                         size="sm"
                         variant="secondary"
                         onClick={() => openOutcomeEditor(trade)}
                       >
                         OUTCOME
                       </TerminalButton>
                       <TerminalButton
                         size="sm"
                         variant="primary"
                         disabled={!canExport}
                         onClick={() => trade.id && openEditor(trade.id)}
                       >
                         EXPORT
                       </TerminalButton>
                     </div>
                  </div>

                  {editingTradeId === trade.id && (
                    <div className="mt-3 border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3">
                      <div className="text-[10px] font-mono-terminal uppercase tracking-[0.12em] text-[var(--text-secondary)] mb-2">
                        POST-TRADE OUTCOME
                      </div>
                      <div className="grid grid-cols-3 gap-3 text-xs">
                        <label className="flex flex-col gap-1">
                          Exit Price
                          <input
                            type="number"
                            value={outcomeDraft.exitPrice}
                            onChange={(event) =>
                              setOutcomeDraft((prev) => ({
                                ...prev,
                                exitPrice: event.target.value
                              }))
                            }
                            className="bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)] px-2 py-1"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          PnL
                          <input
                            type="number"
                            value={outcomeDraft.pnl}
                            onChange={(event) =>
                              setOutcomeDraft((prev) => ({ ...prev, pnl: event.target.value }))
                            }
                            className="bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)] px-2 py-1"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          Outcome
                          <select
                            value={outcomeDraft.winLoss}
                            onChange={(event) =>
                              setOutcomeDraft((prev) => ({
                                ...prev,
                                winLoss: event.target.value
                              }))
                            }
                            className="bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)] px-2 py-1"
                          >
                            <option value="">Select</option>
                            <option value="Win">Win</option>
                            <option value="Loss">Loss</option>
                            <option value="Breakeven">Breakeven</option>
                          </select>
                        </label>
                      </div>
                      {trade.notes && (
                        <div className="mt-3 text-[10px] font-mono-terminal text-[var(--text-muted)]">
                          PRE-TRADE NOTES (READ ONLY): {trade.notes}
                        </div>
                      )}
                      <div className="mt-3 flex gap-2">
                        <TerminalButton
                          size="sm"
                          variant="primary"
                          disabled={savingOutcome}
                          onClick={() => saveOutcome(trade.id)}
                        >
                          {savingOutcome ? "SAVING..." : "SAVE OUTCOME"}
                        </TerminalButton>
                        <TerminalButton
                          size="sm"
                          variant="secondary"
                          onClick={closeOutcomeEditor}
                        >
                          CANCEL
                        </TerminalButton>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
