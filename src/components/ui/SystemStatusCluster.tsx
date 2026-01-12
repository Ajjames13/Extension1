import React from 'react';

type RecorderState = 'IDLE' | 'ARMING' | 'RECORDING' | 'STOPPING' | 'TEMP_SAVED';
type MediaState = 'none' | 'temp' | 'library_raw' | 'export_ready' | 'expired';

interface SystemStatusClusterProps {
  recorderState: RecorderState;
  ready: boolean;
  mediaState: MediaState;
}

const formatRecorderState = (state: RecorderState) => {
  if (state === 'IDLE') return 'STANDBY';
  if (state === 'TEMP_SAVED') return 'TEMP SAVED';
  return state;
};

const formatMediaState = (state: MediaState) => {
  if (state === 'library_raw') return 'RAW';
  if (state === 'export_ready') return 'EXPORT READY';
  return state.toUpperCase();
};

export const SystemStatusCluster: React.FC<SystemStatusClusterProps> = ({
  recorderState,
  ready,
  mediaState
}) => {
  return (
    <div className="pointer-events-none absolute right-3 top-3 z-10 flex flex-col gap-1 text-[10px] font-mono-terminal uppercase tracking-[0.12em]">
      <div className="pointer-events-none rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[var(--text-secondary)]">
        REC {formatRecorderState(recorderState)}
      </div>
      <div className="pointer-events-none rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[var(--text-secondary)]">
        {ready ? 'READY' : 'NOT READY'}
      </div>
      {mediaState !== 'none' && (
        <div className="pointer-events-none rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[var(--text-secondary)]">
          MEDIA {formatMediaState(mediaState)}
        </div>
      )}
    </div>
  );
};
