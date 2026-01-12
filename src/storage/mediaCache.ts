import { db } from './db';
import { updateTradeRecord } from './tradeStore';

const TEMP_MEDIA_MAX_AGE_MS = 72 * 60 * 60 * 1000;
const TEMP_MEDIA_MAX_BYTES = 250 * 1024 * 1024;

export const enforceTempMediaRetention = async () => {
  const now = Date.now();
  const all = await db.tempMedia.toArray();

  if (all.length === 0) {
    await markMissingTempMedia();
    return;
  }

  const sorted = [...all].sort((a, b) => a.createdAt - b.createdAt);
  const kept: typeof sorted = [];
  const evicted: typeof sorted = [];

  for (const entry of sorted) {
    if (now - entry.createdAt > TEMP_MEDIA_MAX_AGE_MS) {
      evicted.push(entry);
    } else {
      kept.push(entry);
    }
  }

  let totalBytes = kept.reduce((sum, entry) => sum + (entry.sizeBytes || 0), 0);
  while (totalBytes > TEMP_MEDIA_MAX_BYTES && kept.length > 0) {
    const oldest = kept.shift();
    if (!oldest) break;
    evicted.push(oldest);
    totalBytes -= oldest.sizeBytes || 0;
  }

  if (evicted.length > 0) {
    await db.tempMedia.bulkDelete(evicted.map((entry) => entry.key));
  }

  await markMissingTempMedia(new Set(kept.map((entry) => entry.key)));
};

const markMissingTempMedia = async (existingKeys: Set<string> = new Set()) => {
  const tempTrades = await db.trades.where('media_state').equals('temp').toArray();
  const updates = tempTrades
    .filter((trade) => !trade.temp_media_key || !existingKeys.has(trade.temp_media_key))
    .map((trade) =>
      updateTradeRecord(
        trade.id,
        {
          media_state: 'expired',
          temp_media_key: undefined
        },
        'MEDIA_UPDATED'
      )
    );
  await Promise.all(updates);
};
