import { emitRecorderState } from '../shared/tradeSync';

// State Machine: 'IDLE' | 'ARMING' | 'RECORDING' | 'STOPPING' | 'TEMP_SAVED'
type RecorderState = 'IDLE' | 'ARMING' | 'RECORDING' | 'STOPPING' | 'TEMP_SAVED';
let currentState: RecorderState = 'IDLE';
let activeTradeId: string | null = null;
let activeTabId: number | null = null;
let offscreenCreating: Promise<void> | null = null;
let pendingStreamId: string | null = null;
let armingTimeout: number | null = null;
const RECORDER_STATE_KEY = 'recorderState';
type RecorderStoredState = {
  state: RecorderState;
  tradeId: string | null;
  tabId: number | null;
};

function persistRecorderState() {
  void chrome.storage.local.set({
    [RECORDER_STATE_KEY]: {
      state: currentState,
      tradeId: activeTradeId,
      tabId: activeTabId
    }
  });
}

const logRecorder = (event: string, detail?: Record<string, unknown>) => {
  console.log('[RECORDER]', JSON.stringify({ event, detail, at: new Date().toISOString() }));
};

function setRecorderState(nextState: RecorderState) {
  const tradeIdForEvent = activeTradeId;
  currentState = nextState;
  if (nextState === 'IDLE') {
    pendingStreamId = null;
    activeTradeId = null;
    activeTabId = null;
    if (armingTimeout !== null) {
      clearTimeout(armingTimeout);
      armingTimeout = null;
    }
  }
  persistRecorderState();
  if (tradeIdForEvent) {
    emitRecorderState(tradeIdForEvent, nextState);
  }
}

// Ensure offscreen document exists
async function setupOffscreenDocument(path: string) {
  const existingContexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
  });

  if (existingContexts.length > 0) return;

  if (offscreenCreating) {
    await offscreenCreating;
  } else {
    offscreenCreating = chrome.offscreen.createDocument({
      url: path,
      reasons: ['USER_MEDIA'],
      justification: 'Recording trade execution',
    });
    await offscreenCreating;
    offscreenCreating = null;
  }
}

chrome.runtime.onMessage.addListener((msg: any, sender: any, sendResponse: any) => {
  if (msg.type === 'CMD_GET_RECORDER_STATE') {
    chrome.storage.local.get(RECORDER_STATE_KEY, (stored: Record<string, RecorderStoredState>) => {
      const state = stored?.[RECORDER_STATE_KEY] || {
        state: currentState,
        tradeId: activeTradeId,
        tabId: activeTabId
      };
      sendResponse(state);
    });
    return true;
  }

  if (msg.type === 'CMD_START_TRADE') {
    if (currentState !== 'IDLE' && currentState !== 'TEMP_SAVED') {
      logRecorder('start_ignored', { state: currentState, tradeId: msg.tradeId });
      return;
    }
    const hasStreamId = typeof msg.streamId === 'string' && msg.streamId.trim().length > 0;
    logRecorder('start_clicked', { tradeId: msg.tradeId });
    activeTradeId = msg.tradeId;
    activeTabId = msg.tabId ?? null;
    setRecorderState('ARMING');
    void setupOffscreenDocument('src/offscreen.html').then(() => {
      chrome.runtime.sendMessage({ type: 'RECORDING_STATUS', state: 'ARMING' });

      if (!hasStreamId || !msg.tabId) {
        chrome.runtime.sendMessage({ type: 'RECORDER_ERROR', error: 'MISSING_STREAM_ID', detail: { hasStreamId, tabId: msg.tabId } });
        logRecorder('missing_stream_id', { tradeId: msg.tradeId, hasStreamId, tabId: msg.tabId });
        setRecorderState('IDLE');
        return;
      }

      pendingStreamId = msg.streamId as string;
      chrome.tabs.sendMessage(msg.tabId, { type: 'SHOW_COUNTDOWN' });
      logRecorder('arming', { tradeId: msg.tradeId, tabId: msg.tabId });

      armingTimeout = setTimeout(() => {
        if (currentState !== 'ARMING') return;
        if (!pendingStreamId || pendingStreamId.trim().length === 0) {
          chrome.runtime.sendMessage({ type: 'RECORDER_ERROR', error: 'MISSING_STREAM_ID', detail: { pendingStreamId } });
          logRecorder('arming_failed', { tradeId: msg.tradeId, pendingStreamId });
          setRecorderState('IDLE');
          return;
        }
        chrome.runtime.sendMessage({
          target: 'offscreen',
          type: 'START_RECORDING',
          streamId: pendingStreamId,
          tradeId: activeTradeId
        });
        logRecorder('start_sent', { tradeId: activeTradeId });
        pendingStreamId = null;
      }, 5000) as unknown as number;
    });
  }

  if (msg.type === 'CMD_STOP_TRADE') {
    if (currentState === 'ARMING') {
      logRecorder('arming_cancelled', { tradeId: activeTradeId });
      const tabId = activeTabId;
      setRecorderState('IDLE');
      chrome.runtime.sendMessage({ type: 'RECORDING_STATUS', state: 'IDLE' });
      if (tabId) {
        chrome.tabs.sendMessage(tabId, { type: 'HIDE_COUNTDOWN' });
      }
      return;
    }

    if (currentState === 'RECORDING') {
      logRecorder('stop_clicked', { tradeId: activeTradeId });
      setRecorderState('STOPPING');
      chrome.runtime.sendMessage({
        target: 'offscreen',
        type: 'STOP_RECORDING',
        tradeId: activeTradeId
      });
      chrome.runtime.sendMessage({ type: 'RECORDING_STATUS', state: 'STOPPING' });
    }
  }

  if (msg.type === 'RECORDING_STATUS' && msg.state) {
    setRecorderState(msg.state as RecorderState);
    logRecorder('state_updated', { state: msg.state, tradeId: msg.tradeId ?? activeTradeId });
  }

  if (msg.type === 'RECORDER_ERROR') {
    console.error('>> RECORDER ERROR', msg.error);
    logRecorder('error', { error: msg.error, tradeId: activeTradeId });
    setRecorderState('IDLE');
  }

  if (msg.type === 'TRADE_SYNC_EVENT' && msg.event && !msg.forwarded) {
    chrome.runtime.sendMessage({ type: 'TRADE_SYNC_EVENT', forwarded: true, event: msg.event }, () => {
      void chrome.runtime.lastError;
    });
  }
});
