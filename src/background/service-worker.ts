// State Machine: 'IDLE' | 'COUNTDOWN' | 'RECORDING'
let currentState = 'IDLE';
let activeTradeId: string | null = null;
let offscreenCreating: Promise<void> | null = null;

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

chrome.runtime.onMessage.addListener(async (msg: any, sender: any, sendResponse: any) => {
  if (msg.type === 'CMD_START_TRADE') {
    console.log('>> SW: Starting Trade Sequence', msg.tradeId);
    activeTradeId = msg.tradeId;
    currentState = 'COUNTDOWN';
    await setupOffscreenDocument('src/offscreen.html');

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.id) {
      chrome.tabs.sendMessage(tab.id, { type: 'SHOW_COUNTDOWN' });
      
      setTimeout(() => {
         if (currentState !== 'COUNTDOWN') return;

         chrome.tabCapture.getMediaStreamId({ consumerTabId: tab.id }, (streamId: string) => {
            if (!streamId) {
               console.error('>> SW: No Stream ID');
               return;
            }
            chrome.runtime.sendMessage({
              target: 'offscreen',
              type: 'START_RECORDING',
              streamId: streamId,
              tradeId: activeTradeId
            });
            currentState = 'RECORDING';
         });
      }, 5000);
    }
  }

  if (msg.type === 'CMD_STOP_TRADE') {
    chrome.runtime.sendMessage({
      target: 'offscreen',
      type: 'STOP_RECORDING',
      tradeId: activeTradeId
    });
    currentState = 'IDLE';
    activeTradeId = null;
  }

  if (msg.type === 'RECORDER_ERROR') {
    console.error('>> RECORDER ERROR', msg.error);
    currentState = 'IDLE';
  }
});