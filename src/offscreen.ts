import { db } from './storage/db';

let recorder: MediaRecorder | null = null;
let dataChunks: { data: Blob, timestamp: number }[] = [];
let isRecording = false;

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
  if (isRecording) return;
  
  const statusEl = document.getElementById('status');
  if (statusEl) statusEl.innerText = 'RECORDING...';

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        mandatory: {
          chromeMediaSource: 'tab',
          chromeMediaSourceId: streamId
        }
      } as any
    });

    recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9' });
    dataChunks = [];

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) {
        dataChunks.push({ data: e.data, timestamp: Date.now() });
      }
    };

    recorder.start(500); 
    isRecording = true;
    chrome.runtime.sendMessage({ type: 'RECORDING_STATUS', state: 'RECORDING' });

  } catch (err) {
    console.error('>> RECORDER ERROR:', err);
    chrome.runtime.sendMessage({ type: 'RECORDER_ERROR', error: JSON.stringify(err) });
  }
}

async function stopRecording(tradeId: string) {
  if (!recorder || !isRecording) return;

  const statusEl = document.getElementById('status');
  if (statusEl) statusEl.innerText = 'PROCESSING...';

  recorder.stop();
  recorder.stream.getTracks().forEach(t => t.stop());
  isRecording = false;

  const stopTime = Date.now();
  const cutoffTime = stopTime - 2000; 
  
  const keptChunks = dataChunks
    .filter(chunk => chunk.timestamp < cutoffTime)
    .map(c => c.data); 

  const finalChunks = keptChunks.length > 0 ? keptChunks : dataChunks.map(c => c.data);
  const blob = new Blob(finalChunks, { type: 'video/webm' });
  const clipId = crypto.randomUUID();
  
  try {
    await db.clips.add({
      id: clipId,
      tradeId: tradeId,
      blob: blob,
      createdAt: Date.now(),
      durationSec: (stopTime - (dataChunks[0]?.timestamp || stopTime)) / 1000,
      meta: { width: 0, height: 0, mimeType: 'video/webm' },
      edits: { trimStartMs: 0, trimEndMs: 0, blurRegions: [], speedFactor: 1 }
    });

    const trade = await db.trades.get(tradeId);
    if (trade) {
      await db.trades.update(tradeId, { clipId: clipId, clipStatus: 'ready' });
    }

    if (statusEl) statusEl.innerText = 'SAVED';
    chrome.runtime.sendMessage({ type: 'RECORDING_SAVED', clipId });
    chrome.runtime.sendMessage({ type: 'RECORDING_STATUS', state: 'IDLE' });

  } catch (e) {
    console.error(e);
  }
}
