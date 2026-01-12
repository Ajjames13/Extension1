export type TradeSyncEvent =
  | { type: 'TRADE_UPDATED'; tradeId: string; updatedAt: number }
  | { type: 'MEDIA_UPDATED'; tradeId: string; mediaState: string; updatedAt: number }
  | { type: 'RECORDER_STATE'; tradeId: string; recorderState: string; t_ms: number }
  | { type: 'EXPORT_PROGRESS'; tradeId: string; pct: number; stage: string }
  | { type: 'ERROR'; tradeId: string; code: string; message: string };

const CHANNEL_NAME = 'trade_state';
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;

const safeSendRuntime = (event: TradeSyncEvent) => {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
  try {
    chrome.runtime.sendMessage({ type: 'TRADE_SYNC_EVENT', event }, () => {
      void chrome.runtime.lastError;
    });
  } catch {
    // Ignore missing runtime contexts.
  }
};

export const emitTradeEvent = (event: TradeSyncEvent) => {
  channel?.postMessage(event);
  safeSendRuntime(event);
};

export const emitTradeUpdated = (tradeId: string, updatedAt: number) => {
  emitTradeEvent({ type: 'TRADE_UPDATED', tradeId, updatedAt });
};

export const emitMediaUpdated = (tradeId: string, mediaState: string, updatedAt: number) => {
  emitTradeEvent({ type: 'MEDIA_UPDATED', tradeId, mediaState, updatedAt });
};

export const emitRecorderState = (tradeId: string, recorderState: string) => {
  emitTradeEvent({
    type: 'RECORDER_STATE',
    tradeId,
    recorderState,
    t_ms: Date.now()
  });
};

export const emitExportProgress = (tradeId: string, pct: number, stage: string) => {
  emitTradeEvent({ type: 'EXPORT_PROGRESS', tradeId, pct, stage });
};

export const emitSyncError = (tradeId: string, code: string, message: string) => {
  emitTradeEvent({ type: 'ERROR', tradeId, code, message });
};

export const subscribeTradeEvents = (handler: (event: TradeSyncEvent) => void) => {
  const channelListener = (event: MessageEvent<TradeSyncEvent>) => {
    if (event.data) handler(event.data);
  };
  channel?.addEventListener('message', channelListener);

  const runtimeListener = (msg: any) => {
    if (msg?.type === 'TRADE_SYNC_EVENT' && msg.event) {
      handler(msg.event as TradeSyncEvent);
    }
  };

  if (!channel && typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener(runtimeListener);
  }

  return () => {
    channel?.removeEventListener('message', channelListener);
    if (!channel && typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
      chrome.runtime.onMessage.removeListener(runtimeListener);
    }
  };
};
