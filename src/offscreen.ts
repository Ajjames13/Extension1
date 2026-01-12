import { db } from './storage/db';
import { updateTradeRecord } from './storage/tradeStore';

type RecorderState = 'IDLE' | 'ARMING' | 'RECORDING' | 'STOPPING' | 'TEMP_SAVED';

let recorder: MediaRecorder | null = null;
let dataChunks: { data: Blob; timestamp: number }[] = [];
let isRecording = false;
let activeStream: MediaStream | null = null;
let activeTradeId: string | null = null;

const logRecorder = (event: string, detail?: Record<string, unknown>) => {
  console.log('[RECORDER]', JSON.stringify({ event, detail, at: new Date().toISOString() }));
};

logRecorder('offscreen_loaded');
window.addEventListener('pagehide', () => {
  logRecorder('offscreen_unloaded');
});

const sendStatus = (state: RecorderState, payload?: Record<string, unknown>) => {
  chrome.runtime.sendMessage({ type: 'RECORDING_STATUS', state, ...payload });
};

chrome.runtime.onMessage.addListener((message: any, sender, sendResponse) => {
  if (message.target !== 'offscreen') return;

  if (message.type === 'STOP_RECORDING') {
    logRecorder('stop_message_received', {
      tradeId: message.tradeId,
      isRecording,
      recorderState: recorder?.state ?? 'none'
    });
    sendResponse({ ok: true, type: 'STOP_RECORDING' });
    void stopRecording(message.tradeId, {
      discard: Boolean(message.discard),
      reason: message.reason
    });
    return;
  }

  if (message.type === 'START_RECORDING') {
    sendResponse({ ok: true, type: 'START_RECORDING' });
    void startRecording(message.streamId, message.tradeId);
    return;
  }
});

async function startRecording(streamId: string, tradeId: string) {
  if (isRecording) {
    logRecorder('start_ignored', { reason: 'already_recording', tradeId });
    return;
  }
  if (!streamId) {
    chrome.runtime.sendMessage({ type: 'RECORDER_ERROR', error: 'MISSING_STREAM_ID' });
    logRecorder('stream_error', { tradeId, error: 'MISSING_STREAM_ID' });
    return;
  }
  
  const statusEl = document.getElementById('status');
  if (statusEl) statusEl.innerText = 'RECORDING...';
  activeTradeId = tradeId;

  try {
    logRecorder('stream_request', { tradeId });
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        mandatory: {
          chromeMediaSource: 'tab',
          chromeMediaSourceId: streamId
        }
      } as any
    });

    activeStream = stream;
    activeStream.getTracks().forEach((track) => {
      track.addEventListener('ended', () => {
        if (!isRecording) return;
        logRecorder('track_ended', { tradeId });
        void stopRecording(tradeId, { discard: true, reason: 'track_ended' });
      });
    });
    logRecorder('stream_obtained', { tradeId });
    const mimeType = selectRecorderMimeType();
    logRecorder('mime_selected', { tradeId, mimeType: mimeType ?? 'default' });
    recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    dataChunks = [];

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) {
        dataChunks.push({ data: e.data, timestamp: Date.now() });
      }
    };

    recorder.onstart = () => {
      isRecording = true;
      logRecorder('recorder_started', { tradeId });
      sendStatus('RECORDING', { tradeId });
    };

    recorder.start(500);

  } catch (err) {
    const error = err as { name?: string; message?: string; constraint?: string };
    const detail = {
      name: error?.name,
      message: error?.message,
      constraint: error?.constraint
    };
    console.error('>> RECORDER ERROR:', detail, err);
    chrome.runtime.sendMessage({ type: 'RECORDER_ERROR', error: 'STREAM_FAILED', detail });
    logRecorder('stream_error', { tradeId, ...detail });
  }
}

async function stopRecording(tradeId: string, options?: { discard?: boolean; reason?: string }) {
  const discard = options?.discard ?? false;
  const reason = options?.reason;
  if (!recorder && !activeStream) {
    logRecorder('stop_ignored', { reason: 'no_recorder', tradeId, discard, detail: reason });
    if (discard) {
      sendStatus('IDLE', { tradeId, reason: reason ?? 'discarded' });
    }
    return;
  }

  const statusEl = document.getElementById('status');
  if (statusEl) statusEl.innerText = 'PROCESSING...';

  sendStatus('STOPPING', { tradeId });
  logRecorder('stop_requested', {
    tradeId,
    recorderState: recorder?.state ?? 'none',
    isRecording
  });

  const stopped = new Promise<void>((resolve) => {
    if (!recorder) {
      resolve();
      return;
    }
    recorder.onstop = () => resolve();
    recorder.onerror = (event) => {
      const error = (event as MediaRecorderErrorEvent).error;
      logRecorder('recorder_stop_error', {
        tradeId,
        name: error?.name,
        message: error?.message
      });
      resolve();
    };
    if (recorder.state === 'inactive') {
      resolve();
      return;
    }
    try {
      recorder.stop();
    } catch (err) {
      logRecorder('recorder_stop_exception', { tradeId, error: String(err) });
      resolve();
    }
  });

  await stopped;
  logRecorder('recorder_stopped', {
    tradeId,
    recorderState: recorder?.state ?? 'none',
    hasStream: Boolean(activeStream)
  });
  if (activeStream) {
    logRecorder('stream_tracks_stop', {
      tradeId,
      trackCount: activeStream.getTracks().length
    });
    activeStream.getTracks().forEach((t) => t.stop());
  }
  activeStream = null;
  isRecording = false;
  activeTradeId = null;

  if (discard) {
    dataChunks = [];
    if (statusEl) statusEl.innerText = 'IDLE';
    sendStatus('IDLE', { tradeId, reason: reason ?? 'discarded' });
    logRecorder('recording_discarded', { tradeId, reason });
    return;
  }

  const stopTime = Date.now();
  const cutoffTime = stopTime - 2000;

  const keptChunks = dataChunks
    .filter((chunk) => chunk.timestamp < cutoffTime)
    .map((c) => c.data);

  const finalChunks = keptChunks.length > 0 ? keptChunks : dataChunks.map((c) => c.data);
  const blob = new Blob(finalChunks, { type: 'video/webm' });
  const tempMediaKey = `temp_${tradeId}_${Date.now()}`;
  const durationSec = (stopTime - (dataChunks[0]?.timestamp || stopTime)) / 1000;
  logRecorder('blob_finalized', { tradeId, durationSec, sizeBytes: blob.size });

  try {
    const thumb = await generateThumbnail(blob);
    await db.tempMedia.add({
      key: tempMediaKey,
      tradeId,
      blob,
      thumb: thumb || undefined,
      createdAt: Date.now(),
      durationSec,
      sizeBytes: blob.size,
      mimeType: blob.type
    });

    await updateTradeRecord(
      tradeId,
      {
        media_state: 'temp',
        temp_media_key: tempMediaKey,
        clipStatus: 'ready'
      },
      'MEDIA_UPDATED'
    );

    if (statusEl) statusEl.innerText = 'SAVED';
    chrome.runtime.sendMessage({ type: 'RECORDING_SAVED', tempMediaKey, tradeId, durationSec });
    sendStatus('TEMP_SAVED', { tradeId });
    logRecorder('temp_saved', { tradeId, tempMediaKey, durationSec });
  } catch (e) {
    console.error(e);
    chrome.runtime.sendMessage({ type: 'RECORDER_ERROR', error: 'CACHE_WRITE_FAILED' });
    logRecorder('temp_save_failed', { tradeId, error: String(e) });
  } finally {
    dataChunks = [];
  }
}

const generateThumbnail = async (blob: Blob) => {
  const video = document.createElement('video');
  const url = URL.createObjectURL(blob);
  video.src = url;
  video.muted = true;
  video.playsInline = true;

  try {
    await new Promise((resolve, reject) => {
      video.onloadeddata = resolve;
      video.onerror = reject;
    });
    const targetWidth = video.videoWidth || 640;
    const targetHeight = video.videoHeight || 360;
    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
    const blobThumb = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((out) => resolve(out), 'image/jpeg', 0.8)
    );
    return blobThumb;
  } catch (e) {
    logRecorder('thumb_failed', { error: String(e) });
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
};

const selectRecorderMimeType = () => {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }
  return null;
};
