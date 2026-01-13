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
  updatedAt?: number;
};

function persistRecorderState() {
  void chrome.storage.local.set({
    [RECORDER_STATE_KEY]: {
      state: currentState,
      tradeId: activeTradeId,
      tabId: activeTabId,
      updatedAt: Date.now()
    }
  });
}

const logRecorder = (event: string, detail?: Record<string, unknown>) => {
  console.log('[RECORDER]', JSON.stringify({ event, detail, at: new Date().toISOString() }));
};

const safeSendTabMessage = (tabId: number, message: Record<string, unknown>) => {
  chrome.tabs.sendMessage(tabId, message, () => {
    void chrome.runtime.lastError;
  });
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

const isActiveState = (state?: RecorderState) =>
  state === 'ARMING' || state === 'RECORDING' || state === 'STOPPING';

const resetStaleState = (storedState: RecorderStoredState | undefined, reason: string) => {
  if (storedState?.tradeId && !activeTradeId) {
    activeTradeId = storedState.tradeId;
  }
  if (storedState?.tabId && !activeTabId) {
    activeTabId = storedState.tabId;
  }
  logRecorder('stale_state_reset', { state: storedState?.state, tradeId: storedState?.tradeId, reason });
  setRecorderState('IDLE');
  chrome.runtime.sendMessage({ type: 'RECORDING_STATUS', state: 'IDLE', reason });
};

const sendStopToOffscreen = async (tradeId: string | null, reason: string, discard = false) => {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT']
  });
  if (contexts.length === 0) {
    logRecorder('stop_offscreen_missing', { tradeId, reason });
    chrome.runtime.sendMessage({ type: 'RECORDER_ERROR', error: 'OFFSCREEN_MISSING' });
    setRecorderState('IDLE');
    return;
  }

  chrome.runtime.sendMessage(
    {
      target: 'offscreen',
      type: 'STOP_RECORDING',
      tradeId,
      discard,
      reason
    },
    () => {
      if (chrome.runtime.lastError) {
        const message = chrome.runtime.lastError.message;
        const isNoResponse = message.includes('message port closed before a response was received');
        if (isNoResponse) {
          logRecorder('stop_sent_no_response', { tradeId, reason });
          return;
        }
        logRecorder('stop_send_failed', {
          tradeId,
          reason,
          error: message
        });
      } else {
        logRecorder('stop_sent', { tradeId, reason });
      }
    }
  );
};

const restoreRecorderState = (callback: () => void) => {
  chrome.storage.local.get(RECORDER_STATE_KEY, (stored: Record<string, RecorderStoredState>) => {
    const saved = stored?.[RECORDER_STATE_KEY];
    if (!saved) {
      callback();
      return;
    }
    if (saved.state && saved.state !== currentState) {
      currentState = saved.state;
    }
    if (saved.tradeId && !activeTradeId) {
      activeTradeId = saved.tradeId;
    }
    if (saved.tabId && !activeTabId) {
      activeTabId = saved.tabId;
    }
    if (isActiveState(saved.state)) {
      chrome.runtime
        .getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })
        .then((contexts) => {
          if (contexts.length === 0) {
            resetStaleState(saved, 'offscreen_missing');
          }
          callback();
        });
      return;
    }
    callback();
  });
};

const abortRecording = (reason: string, tradeIdOverride?: string | null) => {
  const tradeId = activeTradeId ?? tradeIdOverride ?? null;
  logRecorder('recording_abort', { tradeId, reason, state: currentState });
  void sendStopToOffscreen(tradeId, reason, true);
  setRecorderState('IDLE');
  chrome.runtime.sendMessage({ type: 'RECORDING_STATUS', state: 'IDLE', reason });
};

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
      const saved = stored?.[RECORDER_STATE_KEY];
      const state = saved || {
        state: currentState,
        tradeId: activeTradeId,
        tabId: activeTabId
      };
      if (!isActiveState(state.state)) {
        sendResponse(state);
        return;
      }
      chrome.runtime
        .getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })
        .then((contexts) => {
          if (contexts.length === 0) {
            resetStaleState(saved, 'offscreen_missing');
            sendResponse({ state: 'IDLE', tradeId: null, tabId: null, reason: 'offscreen_missing' });
            return;
          }
          sendResponse(state);
        });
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
      safeSendTabMessage(msg.tabId, { type: 'SHOW_COUNTDOWN' });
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
    const handleStop = () => {
      logRecorder('stop_command_received', {
        tradeId: msg.tradeId,
        activeTradeId,
        state: currentState
      });
      const stopTradeId = activeTradeId ?? (typeof msg.tradeId === 'string' ? msg.tradeId : null);
      if (currentState === 'ARMING') {
        logRecorder('arming_cancelled', { tradeId: stopTradeId });
        const tabId = activeTabId;
        setRecorderState('IDLE');
        chrome.runtime.sendMessage({ type: 'RECORDING_STATUS', state: 'IDLE' });
        if (tabId) {
          safeSendTabMessage(tabId, { type: 'HIDE_COUNTDOWN' });
        }
        return;
      }

      if (currentState === 'RECORDING') {
        logRecorder('stop_clicked', { tradeId: stopTradeId });
        setRecorderState('STOPPING');
        void sendStopToOffscreen(stopTradeId, 'recording', false);
        chrome.runtime.sendMessage({ type: 'RECORDING_STATUS', state: 'STOPPING' });
      } else {
        if (stopTradeId) {
          logRecorder('stop_forwarded_without_state', { tradeId: stopTradeId, state: currentState });
          void sendStopToOffscreen(stopTradeId, 'state_mismatch', false);
        } else {
          logRecorder('stop_ignored', { tradeId: stopTradeId, state: currentState });
        }
      }
    };

    if (!activeTradeId && currentState === 'IDLE') {
      logRecorder('stop_state_restore_attempt', { tradeId: msg.tradeId });
      restoreRecorderState(handleStop);
      return;
    }

    handleStop();
  }

  if (msg.type === 'RECORDING_STATUS' && msg.state) {
    if (msg.tradeId && !activeTradeId) {
      activeTradeId = msg.tradeId;
    }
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

chrome.tabs.onRemoved.addListener((tabId) => {
  if (!activeTabId || tabId !== activeTabId) return;
  if (currentState === 'ARMING' || currentState === 'RECORDING' || currentState === 'STOPPING') {
    abortRecording('tab_closed', activeTradeId);
  }
});

chrome.runtime.onSuspend.addListener(() => {
  if (currentState === 'ARMING' || currentState === 'RECORDING' || currentState === 'STOPPING') {
    abortRecording('service_worker_suspended', activeTradeId);
  }
});
