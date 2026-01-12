import React, { useEffect, useMemo, useState } from 'react';
import type { LibraryEntry } from '../../storage/db';
import { db, Trade } from '../../storage/db';
import { settingsStore } from '../../storage/settingsStore';
import { ensureLibraryEntry, getLibraryEntry, requestLibraryEntry } from '../../storage/libraryStore';
import { readLibraryFileBlob, writeLibraryBundle } from '../../storage/libraryWriter';
import { generateThumbnail, getVideoDuration } from '../../shared/mediaUtils';
import { videoProcessor } from '../../services/ffmpeg';
import { TerminalButton } from '../ui/TerminalButton';

type WizardStep = 'LIBRARY' | 'PREVIEW' | 'TIMING' | 'CAPTIONS' | 'EXPORT';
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
  const [libraryStatus, setLibraryStatus] = useState<'checking' | 'missing' | 'needs_permission' | 'ready'>('checking');

  const [step, setStep] = useState<WizardStep>('LIBRARY');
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

  const steps: WizardStep[] = ['LIBRARY', 'PREVIEW', 'TIMING', 'CAPTIONS', 'EXPORT'];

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
        const entry = await getLibraryEntry();
        if (!isMounted) return;
        if (!entry) {
          setLibraryEntry(null);
          setLibraryStatus('missing');
          return;
        }

        const permission = await entry.handle.queryPermission({ mode: 'readwrite' });
        if (!isMounted) return;
        setLibraryEntry(entry);
        setLibraryStatus(permission === 'granted' ? 'ready' : 'needs_permission');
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
    if (libraryStatus === 'ready' && step === 'LIBRARY') {
      setStep('PREVIEW');
    }
    if (libraryStatus !== 'ready' && step !== 'LIBRARY') {
      setStep('LIBRARY');
    }
  }, [libraryStatus, step]);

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

  const trimmedDuration = useMemo(() => {
    const raw = sourceDuration || 0;
    return Math.max(0, raw - Math.max(0, trimStartSec) - Math.max(0, trimEndSec));
  }, [sourceDuration, trimStartSec, trimEndSec]);

  const computedSpeed = useMemo(() => {
    const finalValue = typeof finalLengthSec === 'number' ? finalLengthSec : Number(finalLengthSec || 0);
    if (!finalValue || trimmedDuration <= 0) return 0;
    return trimmedDuration / finalValue;
  }, [finalLengthSec, trimmedDuration]);

  const updateTrade = async (changes: Partial<Trade>) => {
    if (!trade) return;
    await db.trades.update(trade.id, changes);
    setTrade((prev) => (prev ? { ...prev, ...changes } : prev));
  };

  const handleLibrarySelect = async () => {
    try {
      if (libraryEntry) {
        const permission = await libraryEntry.handle.requestPermission({ mode: 'readwrite' });
        if (permission === 'granted') {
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
      const permission = await entry.handle.queryPermission({ mode: 'readwrite' });
      setLibraryEntry(entry);
      setLibraryStatus(permission === 'granted' ? 'ready' : 'needs_permission');
      setBanner({ level: 'success', message: `Library connected: ${entry.name}` });
    } catch (error: any) {
      setBanner({ level: 'error', message: `Library connection failed: ${error?.message || 'Unknown error'}` });
    }
  };

  const validateTiming = () => {
    const finalValue = typeof finalLengthSec === 'number' ? finalLengthSec : Number(finalLengthSec || 0);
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
      trimStartSec: Math.max(0, trimStartSec),
      trimEndSec: Math.max(0, trimEndSec),
      finalLengthSec: finalValue,
      computedSpeed,
      preset: exportPreset,
      captionsFields: captions,
      rawDurationSec: rawDuration,
      trimmedDurationSec: trimmedDuration,
      updatedAt: new Date().toISOString()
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

    setBanner(null);
    setExportStatus('PROCESSING');
    setProgress(0);

    const finalValue = typeof finalLengthSec === 'number' ? finalLengthSec : Number(finalLengthSec || 0);

    try {
      const entry = await ensureLibraryEntry();
      if (!entry) {
        setBanner({ level: 'warn', message: 'Library not set. Export canceled.' });
        setExportStatus('IDLE');
        setStep('LIBRARY');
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
        await updateTrade({ library_paths: libraryPaths, media_state: 'library_raw' });
      }

      const trimStart = Math.max(0, trimStartSec);
      const trimEnd = Math.max(trimStart + 0.05, rawDuration - Math.max(0, trimEndSec));
      const speed = trimmedDuration / finalValue;

      const exportBlob = await videoProcessor.processClip(
        sourceBlob,
        { trimStart, trimEnd, speed, preset: exportPreset },
        (prog) => setProgress(Math.round(prog * 100))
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
      await updateTrade({ library_paths: libraryPaths, media_state: 'export_ready' });

      await settingsStore.updateSettings({
        lastExportPreset: exportPreset,
        defaultTargetDurationSec: finalValue
      });

      setExportStatus('DONE');
      setBanner({ level: 'success', message: 'Export complete.' });
      setExportPreviewUrl(URL.createObjectURL(exportBlob));
    } catch (error: any) {
      setExportStatus('ERROR');
      setBanner({ level: 'error', message: `Export failed: ${error?.message || 'Unknown error'}` });
    }
  };

  const goNext = () => {
    if (step === 'TIMING' && !validateTiming()) return;
    const idx = steps.indexOf(step);
    if (idx < steps.length - 1) setStep(steps[idx + 1]);
  };

  const goBack = () => {
    const idx = steps.indexOf(step);
    if (idx > 0) setStep(steps[idx - 1]);
  };

  const toggleCaption = (key: string) => {
    setCaptions((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const mediaBadge = sourceOrigin ? sourceOrigin.replace('_', ' ').toUpperCase() : 'UNKNOWN';
  const progressLabel = exportStatus === 'PROCESSING' ? `${progress}%` : exportStatus;

  return (
    <div className="min-h-screen bg-[var(--bg-gunmetal)] text-[var(--text-primary)] p-4">
      <div className="max-w-5xl mx-auto flex flex-col gap-4">
        <header className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <div>
            <h1 className="text-[14px] font-semibold font-inter uppercase tracking-[0.08em]">
              EXPORT WIZARD
            </h1>
            <p className="text-xs text-[var(--text-secondary)] font-mono-terminal">
              {trade ? `${trade.instrument} // ${trade.setupTag}` : 'Loading trade...'}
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

        <div className="flex gap-2 text-[10px] font-mono-terminal uppercase tracking-[0.12em]">
          {steps.map((item, index) => (
            <div
              key={item}
              className={`px-2 py-1 border rounded-sm ${step === item ? 'border-[var(--nav-blue)] text-[var(--nav-blue)]' : 'border-[var(--border-subtle)] text-[var(--text-muted)]'}`}
            >
              {index + 1}. {item}
            </div>
          ))}
        </div>

        {loadError && (
          <div className="border border-[var(--danger-red)] bg-[rgba(255,0,0,0.05)] px-3 py-2 text-xs font-mono-terminal">
            {loadError}
          </div>
        )}

        {step === 'LIBRARY' && (
          <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex flex-col gap-3">
            <div className="text-[12px] font-semibold uppercase tracking-[0.08em]">Library Gate</div>
            <p className="text-xs text-[var(--text-secondary)]">
              Select a Library folder to store raw media, exports, and metadata. This is required before export.
            </p>
            <div className="flex items-center gap-3 text-xs font-mono-terminal">
              <span>STATUS:</span>
              <span className="text-[var(--text-secondary)]">
                {libraryStatus === 'ready'
                  ? `CONNECTED (${libraryEntry?.name || 'Library'})`
                  : libraryStatus === 'needs_permission'
                    ? 'PERMISSION REQUIRED'
                    : libraryStatus === 'missing'
                      ? 'NOT SET'
                      : 'CHECKING'}
              </span>
            </div>
            <div className="flex gap-2">
              <TerminalButton onClick={handleLibrarySelect} size="md" variant="primary">
                CONNECT LIBRARY
              </TerminalButton>
              <TerminalButton onClick={() => window.close()} size="md" variant="ghost">
                CANCEL
              </TerminalButton>
            </div>
          </section>
        )}

        {step === 'PREVIEW' && (
          <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[12px] font-semibold uppercase tracking-[0.08em]">Preview</div>
                <div className="text-[10px] font-mono-terminal text-[var(--text-secondary)]">
                  SOURCE: {mediaBadge} // RAW {formatDuration(sourceDuration)}
                </div>
              </div>
              <div className="text-[10px] font-mono-terminal text-[var(--text-muted)]">
                {trade?.id}
              </div>
            </div>
            {previewUrl ? (
              <video src={previewUrl} controls className="w-full max-h-[420px] border border-[var(--border-subtle)]" />
            ) : (
              <div className="text-xs text-[var(--text-muted)] font-mono-terminal">NO MEDIA LOADED</div>
            )}
          </section>
        )}

        {step === 'TIMING' && (
          <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex flex-col gap-4">
            <div className="text-[12px] font-semibold uppercase tracking-[0.08em]">Timing</div>
            <div className="grid grid-cols-3 gap-3">
              <label className="text-xs font-mono-terminal text-[var(--text-secondary)]">
                Trim Start (sec)
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={trimStartSec}
                  onChange={(event) => setTrimStartSec(Number(event.target.value) || 0)}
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
                  className="mt-1 w-full bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)] px-2 py-1"
                />
              </label>
            </div>
            <div className="text-[10px] font-mono-terminal text-[var(--text-muted)]">
              Video will be sped up to fit this length.
            </div>
            <div className="flex items-center justify-between text-xs font-mono-terminal">
              <span>
                Raw: {formatDuration(sourceDuration)} → Final: {formatDuration(typeof finalLengthSec === 'number' ? finalLengthSec : Number(finalLengthSec || 0))}
              </span>
              <span>
                {computedSpeed > 0 ? `${computedSpeed.toFixed(2)}x` : '--'}
              </span>
            </div>
            {finalLengthError && (
              <div className="text-xs text-[var(--danger-red)] font-mono-terminal">{finalLengthError}</div>
            )}
          </section>
        )}

        {step === 'CAPTIONS' && (
          <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex flex-col gap-4">
            <div className="text-[12px] font-semibold uppercase tracking-[0.08em]">Captions</div>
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
          </section>
        )}

        {step === 'EXPORT' && (
          <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex flex-col gap-4">
            <div className="text-[12px] font-semibold uppercase tracking-[0.08em]">Export</div>
            <div className="grid grid-cols-3 gap-2">
              {(['9:16', '16:9', '4:5'] as const).map((preset) => (
                <button
                  key={preset}
                  onClick={() => setExportPreset(preset)}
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
            <div className="flex items-center justify-between text-xs font-mono-terminal text-[var(--text-secondary)]">
              <span>MEDIA: {mediaBadge}</span>
              <span>FINAL: {formatDuration(typeof finalLengthSec === 'number' ? finalLengthSec : Number(finalLengthSec || 0))}</span>
            </div>
            <div className="w-full h-2 bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)]">
              <div
                className="h-full bg-[var(--nav-blue)]"
                style={{ width: `${Math.min(progress, 100)}%` }}
              />
            </div>
            {exportStatus === 'DONE' && exportPreviewUrl && (
              <video src={exportPreviewUrl} controls className="w-full max-h-[300px] border border-[var(--border-subtle)]" />
            )}
            <div className="flex gap-2">
              <TerminalButton
                onClick={handleExport}
                disabled={exportStatus === 'PROCESSING' || !sourceBlob}
                size="md"
                variant="primary"
              >
                {exportStatus === 'PROCESSING' ? 'EXPORTING...' : 'START EXPORT'}
              </TerminalButton>
              <TerminalButton onClick={() => window.close()} size="md" variant="ghost">
                CLOSE
              </TerminalButton>
            </div>
          </section>
        )}

        <div className="flex items-center justify-between">
          <div className="flex gap-2">
            <TerminalButton onClick={goBack} size="sm" variant="secondary" disabled={step === 'LIBRARY'}>
              BACK
            </TerminalButton>
            <TerminalButton
              onClick={goNext}
              size="sm"
              variant="secondary"
              disabled={step === 'EXPORT' || (step === 'LIBRARY' && libraryStatus !== 'ready')}
            >
              NEXT
            </TerminalButton>
          </div>
          <div className="text-[10px] font-mono-terminal text-[var(--text-muted)]">
            {trade ? `TRADE ${trade.id}` : ''}
          </div>
        </div>
      </div>
    </div>
  );
};
