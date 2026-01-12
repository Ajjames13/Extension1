import { db } from './storage/db';
import { updateTradeRecord } from './storage/tradeStore';

type RecorderState = 'IDLE' | 'ARMING' | 'RECORDING' | 'STOPPING' | 'TEMP_SAVED';

let recorder: MediaRecorder | null = null;
let dataChunks: { data: Blob; timestamp: number }[] = [];
let isRecording = false;
let activeStream: MediaStream | null = null;

const logRecorder = (event: string, detail?: Record<string, unknown>) => {
  console.log('[RECORDER]', JSON.stringify({ event, detail, at: new Date().toISOString() }));
};

const sendStatus = (state: RecorderState, payload?: Record<string, unknown>) => {
  chrome.runtime.sendMessage({ type: 'RECORDING_STATUS', state, ...payload });
};

chrome.runtime.onMessage.addListener(async (message: any) => {
  if (message.target !== 'offscreen') return;

  switch (message.type) {
    case 'START_RECORDING':
      startRecording(message.streamId, message.tradeId);
      break;
    case 'STOP_RECORDING':
      stopRecording(message.tradeId);
      break;
  }
});

async function startRecording(streamId: string, tradeId: string) {
  if (isRecording) {
    logRecorder('start_ignored', { reason: 'already_recording', tradeId });
    return;
  }
  
  const statusEl = document.getElementById('status');
  if (statusEl) statusEl.innerText = 'RECORDING...';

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
    logRecorder('stream_obtained', { tradeId });
    recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9' });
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
    console.error('>> RECORDER ERROR:', err);
    chrome.runtime.sendMessage({ type: 'RECORDER_ERROR', error: 'STREAM_FAILED' });
    logRecorder('stream_error', { tradeId, error: String(err) });
  }
}

async function stopRecording(tradeId: string) {
  if (!recorder || !isRecording) {
    logRecorder('stop_ignored', { reason: 'not_recording', tradeId });
    return;
  }

  const statusEl = document.getElementById('status');
  if (statusEl) statusEl.innerText = 'PROCESSING...';

  sendStatus('STOPPING', { tradeId });
  logRecorder('stop_requested', { tradeId });

  const stopped = new Promise<void>((resolve) => {
    if (!recorder) {
      resolve();
      return;
    }
    recorder.onstop = () => resolve();
    recorder.stop();
  });

  await stopped;
  if (activeStream) {
    activeStream.getTracks().forEach((t) => t.stop());
  }
  activeStream = null;
  isRecording = false;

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
