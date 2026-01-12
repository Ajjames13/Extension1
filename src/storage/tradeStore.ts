import { db, Trade } from './db';
import { emitMediaUpdated, emitTradeUpdated } from '../shared/tradeSync';

type SyncEventType = 'TRADE_UPDATED' | 'MEDIA_UPDATED';

const buildDefaults = (tradeId: string, createdAt: number): Trade => ({
  id: tradeId,
  createdAt,
  updatedAt: createdAt,
  date: new Date(createdAt).toISOString().slice(0, 10),
  instrument: '',
  side: 'Long',
  setupTag: 'Uncategorized',
  sessionLabel: '',
  confidenceScore: 5,
  notes: '',
  clipStatus: 'none',
  media_state: 'none',
  commit_state: 'draft'
});

const emitEvent = (type: SyncEventType, tradeId: string, updatedAt: number, mediaState?: string) => {
  if (type === 'MEDIA_UPDATED') {
    emitMediaUpdated(tradeId, mediaState || 'none', updatedAt);
  } else {
    emitTradeUpdated(tradeId, updatedAt);
  }
};

export const updateTradeRecord = async (
  tradeId: string,
  changes: Partial<Trade>,
  eventType: SyncEventType = 'TRADE_UPDATED'
) => {
  const now = Date.now();
  const existing = await db.trades.get(tradeId);

  if (existing) {
    await db.trades.update(tradeId, { ...changes, updatedAt: now });
  } else {
    const createdAt = changes.createdAt ?? now;
    const base = buildDefaults(tradeId, createdAt);
    const record: Trade = {
      ...base,
      ...changes,
      createdAt,
      updatedAt: now,
      date: changes.date || base.date
    };
    await db.trades.put(record);
  }

  emitEvent(eventType, tradeId, now, changes.media_state ?? existing?.media_state);
  return now;
};

export const saveTradeRecord = async (
  trade: Trade,
  eventType: SyncEventType = 'TRADE_UPDATED'
) => {
  const now = Date.now();
  const createdAt = trade.createdAt ?? now;
  const record: Trade = {
    ...buildDefaults(trade.id, createdAt),
    ...trade,
    createdAt,
    updatedAt: now,
    date: trade.date || new Date(createdAt).toISOString().slice(0, 10)
  };

  await db.trades.put(record);
  emitEvent(eventType, trade.id, now, trade.media_state);
  return record;
};
