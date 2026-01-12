import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { LibraryEntry } from '../../storage/db';
import { db, Trade } from '../../storage/db';
import { settingsStore } from '../../storage/settingsStore';
import {
  ensureLibraryEntry,
  getLibraryEntry,
  getLibraryPermissionState,
  isFileSystemAccessSupported,
  requestLibraryEntry,
  requestLibraryPermissionState
} from '../../storage/libraryStore';
import { readLibraryFileBlob, writeLibraryBundle } from '../../storage/libraryWriter';
import { updateTradeRecord } from '../../storage/tradeStore';
import { generateThumbnail, getVideoDuration } from '../../shared/mediaUtils';
import { emitExportProgress, emitSyncError, subscribeTradeEvents } from '../../shared/tradeSync';
import { videoProcessor } from '../../services/ffmpeg';
import { TerminalButton } from '../ui/TerminalButton';

type BannerLevel = 'info' | 'success' | 'warn' | 'error';

type SourceOrigin = 'temp' | 'clip' | 'library_raw';

type ExportStatus = 'IDLE' | 'PROCESSING' | 'DONE' | 'ERROR';

type CaptionField = {
  key: string;
  label: string;
};

const CAPTION_FIELDS: CaptionField[] = [
  { key: 'instrument', label: 'Instrument' },
  { key: 'setupTag', label: 'Setup Tag' },
  { key: 'sessionLabel', label: 'Session' },
  { key: 'side', label: 'Side' },
  { key: 'confidenceScore', label: 'Confidence' },
  { key: 'notes', label: 'Notes' },
  { key: 'pnl', label: 'PnL' },
  { key: 'winLoss', label: 'Outcome' }
];

const formatDuration = (value: number) => {
  const safe = Number.isFinite(value) && value > 0 ? value : 0;
  const minutes = Math.floor(safe / 60);
  const seconds = Math.floor(safe % 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
};

const normalizeNumberInput = (value: string) => {
  if (value.trim() === '') return '';
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : '';
};

export const VideoEditor: React.FC = () => {
  const [trade, setTrade] = useState<Trade | null>(null);
  const [sourceBlob, setSourceBlob] = useState<Blob | null>(null);
  const [sourceDuration, setSourceDuration] = useState(0);
  const [sourceOrigin, setSourceOrigin] = useState<SourceOrigin | null>(null);
  const [sourceThumb, setSourceThumb] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);

  const [libraryEntry, setLibraryEntry] = useState<LibraryEntry | null>(null);
  const [libraryStatus, setLibraryStatus] = useState<
    'checking' | 'missing' | 'needs_permission' | 'ready' | 'unsupported'
  >('checking');

  const [banner, setBanner] = useState<{ level: BannerLevel; message: string } | null>(null);

  const [exportPreset, setExportPreset] = useState<'9:16' | '16:9' | '4:5'>('9:16');
  const [trimStartSec, setTrimStartSec] = useState(0);
  const [trimEndSec, setTrimEndSec] = useState(0);
  const [finalLengthSec, setFinalLengthSec] = useState<number | ''>('');
  const [finalLengthError, setFinalLengthError] = useState<string | null>(null);
  const [captions, setCaptions] = useState<string[]>(['instrument', 'setupTag']);

  const [exportStatus, setExportStatus] = useState<ExportStatus>('IDLE');
  const [progress, setProgress] = useState(0);
  const [exportPreviewUrl, setExportPreviewUrl] = useState<string | null>(null);
  const tradeDraftRef = useRef<Partial<Trade>>({});
  const tradeDraftTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let isMounted = true;

    const loadSettings = async () => {
      const settings = await settingsStore.getSettings();
      if (!isMounted) return;
      setExportPreset(settings.lastExportPreset);
      setFinalLengthSec(settings.defaultTargetDurationSec || '');
      setCaptions(
        settings.defaultCaptionFields && settings.defaultCaptionFields.length > 0
          ? settings.defaultCaptionFields
          : ['instrument', 'setupTag']
      );
    };

    loadSettings();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadLibrary = async () => {
      try {
        if (!isFileSystemAccessSupported()) {
          setLibraryEntry(null);
          setLibraryStatus('unsupported');
          return;
        }
        const entry = await getLibraryEntry();
        if (!isMounted) return;
        if (!entry) {
          setLibraryEntry(null);
          setLibraryStatus('missing');
          return;
        }

        const permission = await getLibraryPermissionState(entry);
        if (!isMounted) return;
        setLibraryEntry(entry);
        setLibraryStatus(permission === 'granted' || permission === 'unknown' ? 'ready' : 'needs_permission');
      } catch {
        if (!isMounted) return;
        setLibraryStatus('missing');
      }
    };

    loadLibrary();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadTrade = async () => {
      const params = new URLSearchParams(window.location.search);
      const tradeId = params.get('tradeId');
      if (!tradeId) {
        setLoadError('Missing trade ID in URL.');
        return;
      }

      const record = await db.trades.get(tradeId);
      if (!isMounted) return;

      if (!record) {
        setLoadError('Trade not found.');
        return;
      }

      setTrade(record);
    };

    loadTrade();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!trade?.id) return;
    const unsubscribe = subscribeTradeEvents((event) => {
      if (event.type !== 'TRADE_UPDATED' && event.type !== 'MEDIA_UPDATED') return;
      if (event.tradeId !== trade.id) return;
      db.trades.get(trade.id).then((record) => {
        if (record) setTrade(record);
      });
    });
    return unsubscribe;
  }, [trade?.id]);

  useEffect(() => {
    if (!trade?.export_profile) return;
    const profile = trade.export_profile as Record<string, any>;
    const trimStart =
      typeof profile.trimStartSec === 'number'
        ? profile.trimStartSec
        : typeof profile.trim_start_ms === 'number'
          ? profile.trim_start_ms / 1000
          : undefined;
    const trimEnd =
      typeof profile.trimEndSec === 'number'
        ? profile.trimEndSec
        : typeof profile.trim_end_ms === 'number'
          ? profile.trim_end_ms / 1000
          : undefined;
    const finalLength =
      typeof profile.finalLengthSec === 'number'
        ? profile.finalLengthSec
        : typeof profile.final_length_sec === 'number'
          ? profile.final_length_sec
          : undefined;
    const preset =
      (profile.preset as '9:16' | '16:9' | '4:5' | undefined) ??
      (profile.aspect_ratio_preset as '9:16' | '16:9' | '4:5' | undefined);
    const captionFields =
      Array.isArray(profile.captionsFields)
        ? profile.captionsFields
        : Array.isArray(profile.captions_fields)
          ? profile.captions_fields
          : undefined;

    if (typeof trimStart === 'number') setTrimStartSec(trimStart);
    if (typeof trimEnd === 'number') setTrimEndSec(trimEnd);
    if (typeof finalLength === 'number') setFinalLengthSec(finalLength);
    if (preset) setExportPreset(preset);
    if (captionFields && captionFields.length > 0) setCaptions(captionFields);
  }, [trade?.export_profile]);

  useEffect(() => {
    let isMounted = true;

    const loadSource = async () => {
      if (!trade) return;
      setLoadError(null);

      if (trade.temp_media_key) {
        const temp = await db.tempMedia.get(trade.temp_media_key);
        if (!isMounted) return;
        if (temp) {
          setSourceBlob(temp.blob);
          setSourceDuration(temp.durationSec || 0);
          setSourceOrigin('temp');
          setSourceThumb(temp.thumb ?? null);
          return;
        }
      }

      if (trade.clipId) {
        const clip = await db.clips.get(trade.clipId);
        if (!isMounted) return;
        if (clip) {
          setSourceBlob(clip.blob);
          setSourceDuration(clip.durationSec || 0);
          setSourceOrigin('clip');
          setSourceThumb(null);
          return;
        }
      }

      if (trade.library_paths?.raw && libraryStatus === 'ready' && libraryEntry) {
        const file = await readLibraryFileBlob(libraryEntry, trade.library_paths.raw);
        const duration = await getVideoDuration(file);
        if (!isMounted) return;
        setSourceBlob(file);
        setSourceDuration(duration);
        setSourceOrigin('library_raw');
        setSourceThumb(null);
        return;
      }

      if (!trade.temp_media_key && !trade.clipId && !trade.library_paths?.raw) {
        setLoadError('No media available for export.');
      } else if (trade.library_paths?.raw && libraryStatus === 'unsupported') {
        setLoadError('Library access not supported in this browser.');
      } else if (trade.library_paths?.raw && libraryStatus !== 'ready') {
        setLoadError('Library access required to preview raw media.');
      } else if (trade.temp_media_key) {
        setLoadError('TEMP media missing.');
      } else {
        setLoadError('Unable to load media.');
      }
    };

    loadSource();

    return () => {
      isMounted = false;
    };
  }, [trade, libraryStatus, libraryEntry]);

  useEffect(() => {
    if (!trade?.library_paths?.export) return;
    if (!libraryEntry || libraryStatus !== 'ready') return;
    if (exportPreviewUrl) return;
    let isMounted = true;
    readLibraryFileBlob(libraryEntry, trade.library_paths.export).then((file) => {
      if (!isMounted) return;
      const url = URL.createObjectURL(file);
      setExportPreviewUrl(url);
    });
    return () => {
      isMounted = false;
    };
  }, [trade?.library_paths?.export, libraryEntry, libraryStatus, exportPreviewUrl]);

  useEffect(() => {
    if (!sourceBlob) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(sourceBlob);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [sourceBlob]);

  useEffect(() => {
    return () => {
      if (exportPreviewUrl) {
        URL.revokeObjectURL(exportPreviewUrl);
      }
    };
  }, [exportPreviewUrl]);

  useEffect(() => {
    return () => {
      if (tradeDraftTimerRef.current) {
        window.clearTimeout(tradeDraftTimerRef.current);
      }
    };
  }, []);

  const trimmedDuration = useMemo(() => {
    const raw = sourceDuration || 0;
    return Math.max(0, raw - Math.max(0, trimStartSec) - Math.max(0, trimEndSec));
  }, [sourceDuration, trimStartSec, trimEndSec]);

  const computedSpeed = useMemo(() => {
    const finalValue = typeof finalLengthSec === 'number' ? finalLengthSec : Number(finalLengthSec || 0);
    if (!finalValue || trimmedDuration <= 0) return 0;
    return trimmedDuration / finalValue;
  }, [finalLengthSec, trimmedDuration]);

  const updateTrade = async (changes: Partial<Trade>, eventType: 'TRADE_UPDATED' | 'MEDIA_UPDATED' = 'TRADE_UPDATED') => {
    if (!trade) return;
    const updatedAt = await updateTradeRecord(trade.id, changes, eventType);
    setTrade((prev) => (prev ? { ...prev, ...changes, updatedAt } : prev));
  };

  const flushTradeDraft = () => {
    if (!trade) return;
    if (tradeDraftTimerRef.current) {
      window.clearTimeout(tradeDraftTimerRef.current);
      tradeDraftTimerRef.current = null;
    }
    const pending = tradeDraftRef.current;
    if (Object.keys(pending).length === 0) return;
    tradeDraftRef.current = {};
    updateTradeRecord(trade.id, pending);
  };

  const scheduleTradeDraft = (changes: Partial<Trade>) => {
    if (!trade) return;
    setTrade((prev) => (prev ? { ...prev, ...changes } : prev));
    tradeDraftRef.current = { ...tradeDraftRef.current, ...changes };
    if (tradeDraftTimerRef.current) {
      window.clearTimeout(tradeDraftTimerRef.current);
    }
    tradeDraftTimerRef.current = window.setTimeout(() => {
      flushTradeDraft();
    }, 500);
  };

  const applyImmediateTradeUpdate = (changes: Partial<Trade>) => {
    if (!trade) return;
    setTrade((prev) => (prev ? { ...prev, ...changes } : prev));
    updateTradeRecord(trade.id, changes);
  };

  const buildExportProfileDraft = (overrides?: Partial<{
    trimStartSec: number;
    trimEndSec: number;
    finalLengthSec: number | '';
    preset: '9:16' | '16:9' | '4:5';
    captionsFields: string[];
  }>) => {
    const nextTrimStart = overrides?.trimStartSec ?? trimStartSec;
    const nextTrimEnd = overrides?.trimEndSec ?? trimEndSec;
    const nextFinalRaw = overrides?.finalLengthSec ?? finalLengthSec;
    const nextFinal = typeof nextFinalRaw === 'number' ? nextFinalRaw : Number(nextFinalRaw || 0);
    const nextPreset = overrides?.preset ?? exportPreset;
    const nextCaptions = overrides?.captionsFields ?? captions;
    const rawDuration = sourceDuration || 0;
    const trimmed = Math.max(0, rawDuration - Math.max(0, nextTrimStart) - Math.max(0, nextTrimEnd));
    const speed = nextFinal > 0 ? trimmed / nextFinal : 0;

    return {
      trimStartSec: Math.max(0, nextTrimStart),
      trimEndSec: Math.max(0, nextTrimEnd),
      finalLengthSec: nextFinal,
      computedSpeed: speed,
      preset: nextPreset,
      captionsFields: nextCaptions,
      rawDurationSec: rawDuration,
      trimmedDurationSec: trimmed,
      updatedAt: new Date().toISOString()
    };
  };

  const flushExportProfile = (overrides?: Partial<{
    trimStartSec: number;
    trimEndSec: number;
    finalLengthSec: number | '';
    preset: '9:16' | '16:9' | '4:5';
    captionsFields: string[];
  }>) => {
    if (!trade) return;
    updateTradeRecord(trade.id, { export_profile: buildExportProfileDraft(overrides) });
  };

  useEffect(() => {
    if (!trade?.id) return;
    const timer = window.setTimeout(() => {
      updateTradeRecord(trade.id, { export_profile: buildExportProfileDraft() });
    }, 500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [trade?.id, trimStartSec, trimEndSec, finalLengthSec, exportPreset, captions, sourceDuration]);

  const handleLibrarySelect = async () => {
    try {
      if (!isFileSystemAccessSupported()) {
        setLibraryStatus('unsupported');
        setBanner({
          level: 'error',
          message: 'File System Access API unavailable. Use a supported desktop browser.'
        });
        return;
      }
      if (libraryEntry) {
        const permission = await requestLibraryPermissionState(libraryEntry);
        if (permission === 'granted' || permission === 'unknown') {
          setLibraryStatus('ready');
          setBanner({ level: 'success', message: `Library access granted: ${libraryEntry.name}` });
          return;
        }
      }

      const entry = await requestLibraryEntry();
      if (!entry) {
        setBanner({ level: 'warn', message: 'Library selection canceled. Export aborted.' });
        return;
      }
      const permission = await getLibraryPermissionState(entry);
      setLibraryEntry(entry);
      setLibraryStatus(permission === 'granted' || permission === 'unknown' ? 'ready' : 'needs_permission');
      setBanner({ level: 'success', message: `Library connected: ${entry.name}` });
    } catch (error: any) {
      setBanner({ level: 'error', message: `Library connection failed: ${error?.message || 'Unknown error'}` });
    }
  };

    const validateTiming = () => {
      const finalValue =
        typeof finalLengthSec === 'number' ? finalLengthSec : Number(finalLengthSec || 0);
    if (!finalValue || finalValue <= 0) {
      setFinalLengthError('Final Video Length is required.');
      return false;
    }
    if (trimmedDuration <= 0) {
      setFinalLengthError('Trim exceeds raw duration.');
      return false;
    }
    setFinalLengthError(null);
    return true;
  };

  const buildExportProfile = (rawDuration: number, finalValue: number) => {
    return {
      ...buildExportProfileDraft({
        trimStartSec,
        trimEndSec,
        finalLengthSec: finalValue,
        preset: exportPreset,
        captionsFields: captions
      }),
      rawDurationSec: rawDuration,
      trimmedDurationSec: trimmedDuration,
      computedSpeed
    };
  };

  const buildMetadata = (paths: Record<string, unknown>, exportProfile: Record<string, unknown>, state: string) => {
    return {
      tradeId: trade?.id,
      createdAt: trade?.createdAt,
      date: trade?.date,
      instrument: trade?.instrument,
      side: trade?.side,
      setupTag: trade?.setupTag,
      sessionLabel: trade?.sessionLabel,
      confidenceScore: trade?.confidenceScore,
      pnl: trade?.pnl,
      winLoss: trade?.winLoss,
      notes: trade?.notes,
      captions_fields: captions,
      export_profile: exportProfile,
      library_paths: paths,
      media_state: state,
      updatedAt: new Date().toISOString()
    };
  };

  const handleExport = async () => {
    if (!trade || !sourceBlob) return;

    if (!validateTiming()) return;

    if (!isFileSystemAccessSupported()) {
      setLibraryStatus('unsupported');
      setBanner({
        level: 'error',
        message: 'File System Access API unavailable. Export requires a supported desktop browser.'
      });
      return;
    }

    setBanner(null);
    setExportStatus('PROCESSING');
    setProgress(0);

      const finalValue =
        typeof finalLengthSec === 'number' ? finalLengthSec : Number(finalLengthSec || 0);

    try {
      const entry = await ensureLibraryEntry();
      if (!entry) {
        setBanner({ level: 'warn', message: 'Library not set. Export canceled.' });
        setExportStatus('IDLE');
        return;
      }

      setLibraryEntry(entry);
      setLibraryStatus('ready');

      const rawDuration = sourceDuration || (await getVideoDuration(sourceBlob));
      const exportProfile = buildExportProfile(rawDuration, finalValue);
      await updateTrade({ export_profile: exportProfile });

      let libraryPaths = trade.library_paths ? { ...trade.library_paths } : {};

      if (!libraryPaths.raw) {
        const thumb = sourceThumb ?? (await generateThumbnail(sourceBlob));
        const rawMeta = buildMetadata(libraryPaths, exportProfile, 'library_raw');
        const rawPaths = await writeLibraryBundle({
          entry,
          trade,
          rawBlob: sourceBlob,
          thumbBlob: thumb,
          metadata: rawMeta
        });
        libraryPaths = { ...libraryPaths, ...rawPaths };
        await writeLibraryBundle({
          entry,
          trade,
          metadata: buildMetadata(libraryPaths, exportProfile, 'library_raw')
        });
        await updateTrade({ library_paths: libraryPaths, media_state: 'library_raw' }, 'MEDIA_UPDATED');
      }

      const trimStart = Math.max(0, trimStartSec);
      const trimEnd = Math.max(trimStart + 0.05, rawDuration - Math.max(0, trimEndSec));
      const speed = trimmedDuration / finalValue;

      const exportBlob = await videoProcessor.processClip(
        sourceBlob,
        { trimStart, trimEnd, speed, preset: exportPreset },
        (prog) => {
          const pct = Math.round(prog * 100);
          setProgress(pct);
          emitExportProgress(trade.id, pct, 'RENDER');
        }
      );

      const exportMeta = buildMetadata(libraryPaths, exportProfile, 'export_ready');
      const exportPaths = await writeLibraryBundle({
        entry,
        trade,
        exportBlob,
        metadata: exportMeta
      });

      libraryPaths = { ...libraryPaths, ...exportPaths };
      await writeLibraryBundle({
        entry,
        trade,
        metadata: buildMetadata(libraryPaths, exportProfile, 'export_ready')
      });
      await updateTrade({ library_paths: libraryPaths, media_state: 'export_ready' }, 'MEDIA_UPDATED');

      await settingsStore.updateSettings({
        lastExportPreset: exportPreset,
        defaultTargetDurationSec: finalValue
      });

      setExportStatus('DONE');
      setBanner({ level: 'success', message: 'Export complete.' });
      setExportPreviewUrl(URL.createObjectURL(exportBlob));
    } catch (error: any) {
      setExportStatus('ERROR');
      emitSyncError(trade.id, 'EXPORT_FAILED', error?.message || 'Unknown error');
      setBanner({ level: 'error', message: `Export failed: ${error?.message || 'Unknown error'}` });
    }
  };

  const handleCommitExport = async () => {
    if (!trade) return;
    if (!validateTiming()) return;
    flushTradeDraft();
    flushExportProfile();
    const now = Date.now();
    if (trade.commit_state !== 'committed') {
      await updateTradeRecord(trade.id, {
        commit_state: 'committed',
        committedAt: trade.committedAt ?? now
      });
      setTrade((prev) =>
        prev
          ? { ...prev, commit_state: 'committed', committedAt: prev.committedAt ?? now }
          : prev
      );
    }
    await handleExport();
  };

  const toggleCaption = (key: string) => {
    setCaptions((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      flushExportProfile({ captionsFields: next });
      return next;
    });
  };

  const mediaBadge = sourceOrigin ? sourceOrigin.replace('_', ' ').toUpperCase() : 'UNKNOWN';
  const progressLabel = exportStatus === 'PROCESSING' ? `${progress}%` : exportStatus;
  const checklistComplete = trade?.checklist?.complete ?? false;
  const requiredFieldsReady = Boolean(trade?.instrument) && Boolean(trade?.setupTag) && Boolean(trade?.side);
  const mediaState = trade?.media_state ?? 'none';
  const canCommitExport =
    requiredFieldsReady &&
    checklistComplete &&
    (mediaState === 'temp' || mediaState === 'library_raw') &&
    exportStatus !== 'PROCESSING';
  const commitLabel = trade?.commit_state === 'committed' ? 'EXPORT' : 'COMMIT + EXPORT';

  return (
    <div className="h-screen bg-[var(--bg-gunmetal)] text-[var(--text-primary)] p-4">
      <div className="h-full flex flex-col gap-4">
        <header className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <div>
            <h1 className="text-[14px] font-semibold font-inter uppercase tracking-[0.08em]">
              PREVIEW WORKSPACE
            </h1>
            <p className="text-xs text-[var(--text-secondary)] font-mono-terminal">
              {trade ? `${trade.instrument || '--'} // ${trade.setupTag || '--'}` : 'Loading trade...'}
            </p>
          </div>
          <div className="text-xs font-mono-terminal text-[var(--text-secondary)]">
            {progressLabel}
          </div>
        </header>

        {banner && (
          <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[11px] font-mono-terminal">
            <span className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-secondary)] mr-2">
              {banner.level.toUpperCase()}
            </span>
            {banner.message}
          </div>
        )}

        {loadError && (
          <div className="border border-[var(--danger-red)] bg-[rgba(255,0,0,0.05)] px-3 py-2 text-xs font-mono-terminal">
            {loadError}
          </div>
        )}

        <div className="flex flex-1 flex-col gap-4 overflow-hidden lg:flex-row">
          <div className="flex flex-1 flex-col gap-3 overflow-hidden">
            <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex flex-col gap-3 flex-1">
              <div className="flex items-center justify-between text-[10px] font-mono-terminal text-[var(--text-secondary)] uppercase tracking-[0.12em]">
                <span>Preview // {mediaBadge}</span>
                <span>RAW {formatDuration(sourceDuration)}</span>
              </div>
              {previewUrl ? (
                <video
                  src={previewUrl}
                  controls
                  className="w-full h-full max-h-[60vh] border border-[var(--border-subtle)] bg-black"
                />
              ) : (
                <div className="text-xs text-[var(--text-muted)] font-mono-terminal">NO MEDIA LOADED</div>
              )}
            </section>

            {exportPreviewUrl && (
              <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3 flex flex-col gap-2">
                <div className="text-[10px] font-mono-terminal uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                  Export Output
                </div>
                <video src={exportPreviewUrl} controls className="w-full max-h-[260px] border border-[var(--border-subtle)]" />
              </section>
            )}
          </div>

          <div className="w-full lg:w-[360px] xl:w-[420px] flex flex-col gap-3 overflow-y-auto">
            <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex flex-col gap-3">
              <div className="text-[12px] font-semibold uppercase tracking-[0.08em]">Trade Log</div>
              <label className="text-xs font-mono-terminal text-[var(--text-secondary)]">
                Instrument
                <input
                  value={trade?.instrument || ''}
                  onChange={(event) =>
                    scheduleTradeDraft({ instrument: event.target.value.toUpperCase() })
                  }
                  onBlur={flushTradeDraft}
                  className="mt-1 w-full bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)] px-2 py-1 uppercase"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => applyImmediateTradeUpdate({ side: 'Long' })}
                  className={`py-2 text-xs font-semibold border ${
                    trade?.side === 'Long'
                      ? 'bg-[var(--bg-input)] border-[var(--border-focus)] text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                  }`}
                >
                  LONG
                </button>
                <button
                  onClick={() => applyImmediateTradeUpdate({ side: 'Short' })}
                  className={`py-2 text-xs font-semibold border ${
                    trade?.side === 'Short'
                      ? 'bg-[var(--bg-input)] border-[var(--border-focus)] text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                  }`}
                >
                  SHORT
                </button>
              </div>
              <label className="text-xs font-mono-terminal text-[var(--text-secondary)]">
                Setup
                <input
                  value={trade?.setupTag || ''}
                  onChange={(event) => scheduleTradeDraft({ setupTag: event.target.value })}
                  onBlur={flushTradeDraft}
                  className="mt-1 w-full bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)] px-2 py-1"
                />
              </label>
              <label className="text-xs font-mono-terminal text-[var(--text-secondary)]">
                Session
                <input
                  value={trade?.sessionLabel || ''}
                  onChange={(event) => scheduleTradeDraft({ sessionLabel: event.target.value })}
                  onBlur={flushTradeDraft}
                  className="mt-1 w-full bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)] px-2 py-1"
                />
              </label>
              <label className="text-xs font-mono-terminal text-[var(--text-secondary)]">
                Confidence (1-10)
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={trade?.confidenceScore ?? 5}
                  onChange={(event) =>
                    applyImmediateTradeUpdate({ confidenceScore: Number(event.target.value) || 5 })
                  }
                  className="mt-1 w-full bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)] px-2 py-1"
                />
              </label>
              <label className="text-xs font-mono-terminal text-[var(--text-secondary)]">
                Notes
                <textarea
                  rows={4}
                  value={trade?.notes || ''}
                  onChange={(event) => scheduleTradeDraft({ notes: event.target.value })}
                  onBlur={flushTradeDraft}
                  className="mt-1 w-full bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)] px-2 py-2"
                />
              </label>
              <div className="text-[10px] font-mono-terminal text-[var(--text-muted)]">
                Commit: {trade?.commit_state === 'committed' ? 'COMMITTED' : 'DRAFT'} -{' '}
                {trade?.committedAt ? new Date(trade.committedAt).toLocaleString() : '--'}
              </div>
            </section>

            <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex flex-col gap-3">
              <div className="text-[12px] font-semibold uppercase tracking-[0.08em]">Checklist</div>
              {trade?.checklist?.items?.length ? (
                <div className="flex flex-col gap-1 text-xs font-mono-terminal">
                  {trade.checklist.items.map((item) => (
                    <div key={item.id} className="flex items-center gap-2">
                      <span className="text-[var(--text-secondary)]">
                        {item.checked ? '[?]' : '[ ]'}
                      </span>
                      <span>{item.label}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-[var(--text-muted)] font-mono-terminal">
                  No checklist snapshot yet.
                </div>
              )}
              <div className="text-[10px] font-mono-terminal text-[var(--text-secondary)]">
                STATUS: {checklistComplete ? 'READY' : 'NOT READY'}
              </div>
            </section>

            <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex flex-col gap-3">
              <div className="text-[12px] font-semibold uppercase tracking-[0.08em]">Export Controls</div>
              <div className="flex items-center justify-between text-xs font-mono-terminal text-[var(--text-secondary)]">
                <span>
                  Library:{' '}
                  {libraryStatus === 'ready'
                    ? `CONNECTED (${libraryEntry?.name || 'Library'})`
                    : libraryStatus === 'needs_permission'
                      ? 'PERMISSION REQUIRED'
                      : libraryStatus === 'missing'
                        ? 'NOT SET'
                        : libraryStatus === 'unsupported'
                          ? 'NOT SUPPORTED'
                        : 'CHECKING'}
                </span>
                <button
                  onClick={handleLibrarySelect}
                  disabled={libraryStatus === 'unsupported'}
                  className="text-[10px] uppercase tracking-[0.12em] text-[var(--nav-blue)]"
                >
                  CONNECT
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label className="text-xs font-mono-terminal text-[var(--text-secondary)]">
                  Trim Start (sec)
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={trimStartSec}
                    onChange={(event) => setTrimStartSec(Number(event.target.value) || 0)}
                    onBlur={() => flushExportProfile()}
                    className="mt-1 w-full bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)] px-2 py-1"
                  />
                </label>
                <label className="text-xs font-mono-terminal text-[var(--text-secondary)]">
                  Trim End (sec)
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={trimEndSec}
                    onChange={(event) => setTrimEndSec(Number(event.target.value) || 0)}
                    onBlur={() => flushExportProfile()}
                    className="mt-1 w-full bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)] px-2 py-1"
                  />
                </label>
                <label className="text-xs font-mono-terminal text-[var(--text-secondary)]">
                  Final Video Length (sec)
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={finalLengthSec}
                    onChange={(event) => {
                      setFinalLengthSec(normalizeNumberInput(event.target.value));
                      setFinalLengthError(null);
                    }}
                    onBlur={() => flushExportProfile()}
                    className="mt-1 w-full bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)] px-2 py-1"
                  />
                </label>
              </div>
              <div className="text-[10px] font-mono-terminal text-[var(--text-muted)]">
                Raw {formatDuration(sourceDuration)} {'->'} Final{' '}
                  {formatDuration(
                    typeof finalLengthSec === 'number' ? finalLengthSec : Number(finalLengthSec || 0),
                  )}{' '}
                ({computedSpeed > 0 ? `${computedSpeed.toFixed(2)}x` : '--'})
              </div>
              {finalLengthError && (
                <div className="text-xs text-[var(--danger-red)] font-mono-terminal">{finalLengthError}</div>
              )}
              <div className="grid grid-cols-3 gap-2">
                {(['9:16', '16:9', '4:5'] as const).map((preset) => (
                  <button
                    key={preset}
                    onClick={() => {
                      setExportPreset(preset);
                      flushExportProfile({ preset });
                    }}
                    className={`py-2 text-xs font-semibold border ${
                      exportPreset === preset
                        ? 'bg-[var(--bg-input)] border-[var(--border-focus)] text-[var(--text-primary)]'
                        : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {CAPTION_FIELDS.map((field) => (
                  <button
                    key={field.key}
                    onClick={() => toggleCaption(field.key)}
                    className={`px-3 py-2 text-xs font-mono-terminal border text-left ${
                      captions.includes(field.key)
                        ? 'border-[var(--border-focus)] text-[var(--text-primary)] bg-[var(--bg-input)]'
                        : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                    }`}
                  >
                    {field.label}
                  </button>
                ))}
              </div>
              <div className="w-full h-2 bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)]">
                <div
                  className="h-full bg-[var(--nav-blue)]"
                  style={{ width: `${Math.min(progress, 100)}%` }}
                />
              </div>
              <TerminalButton
                onClick={handleCommitExport}
                disabled={!canCommitExport || !sourceBlob}
                size="md"
                variant="primary"
                className="w-full"
              >
                {exportStatus === 'PROCESSING' ? 'EXPORTING...' : commitLabel}
              </TerminalButton>
              {!checklistComplete && (
                <div className="text-[10px] font-mono-terminal text-[var(--text-muted)]">
                  Checklist must be complete to commit.
                </div>
              )}
              {!requiredFieldsReady && (
                <div className="text-[10px] font-mono-terminal text-[var(--text-muted)]">
                  Instrument, direction, and setup are required.
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};


