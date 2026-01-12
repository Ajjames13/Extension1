// State Machine: 'IDLE' | 'COUNTDOWN' | 'RECORDING'
let currentState = 'IDLE';
let activeTradeId: string | null = null;
let activeTabId: number | null = null;
let offscreenCreating: Promise<void> | null = null;
let pendingStreamId: string | null = null;
const RECORDER_STATE_KEY = 'recorderState';

function persistRecorderState() {
  void chrome.storage.local.set({
    [RECORDER_STATE_KEY]: {
      state: currentState,
      tradeId: activeTradeId,
      tabId: activeTabId
    }
  });
}

function setRecorderState(nextState: 'IDLE' | 'COUNTDOWN' | 'RECORDING') {
  currentState = nextState;
  if (nextState === 'IDLE') {
    pendingStreamId = null;
    activeTradeId = null;
    activeTabId = null;
  }
  persistRecorderState();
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
    chrome.storage.local.get(RECORDER_STATE_KEY, (stored) => {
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
    console.log('>> SW: Starting Trade Sequence', msg.tradeId);
    activeTradeId = msg.tradeId;
    activeTabId = msg.tabId ?? null;
    setRecorderState('COUNTDOWN');
    void setupOffscreenDocument('src/offscreen.html').then(() => {
      chrome.runtime.sendMessage({ type: 'RECORDING_STATUS', state: 'COUNTDOWN' });

      if (!msg.streamId || !msg.tabId) {
        chrome.runtime.sendMessage({ type: 'RECORDER_ERROR', error: 'MISSING_STREAM_ID' });
        setRecorderState('IDLE');
        return;
      }

      pendingStreamId = msg.streamId as string;
      chrome.tabs.sendMessage(msg.tabId, { type: 'SHOW_COUNTDOWN' });

      setTimeout(() => {
        if (currentState !== 'COUNTDOWN') return;
        if (!pendingStreamId) {
          chrome.runtime.sendMessage({ type: 'RECORDER_ERROR', error: 'MISSING_STREAM_ID' });
          setRecorderState('IDLE');
          return;
        }
        chrome.runtime.sendMessage({
          target: 'offscreen',
          type: 'START_RECORDING',
          streamId: pendingStreamId,
          tradeId: activeTradeId
        });
        setRecorderState('RECORDING');
        pendingStreamId = null;
      }, 5000);
    });
  }

  if (msg.type === 'CMD_STOP_TRADE') {
    chrome.runtime.sendMessage({
      target: 'offscreen',
      type: 'STOP_RECORDING',
      tradeId: activeTradeId
    });
    setRecorderState('IDLE');
    chrome.runtime.sendMessage({ type: 'RECORDING_STATUS', state: 'IDLE' });
  }

  if (msg.type === 'RECORDING_STATUS' && msg.state) {
    setRecorderState(msg.state);
  }

  if (msg.type === 'RECORDER_ERROR') {
    console.error('>> RECORDER ERROR', msg.error);
    setRecorderState('IDLE');
  }
});
