import Dexie, { Table } from 'dexie';

// --- 1. TRADES (Journaling Core) ---
export interface Trade {
  id: string; // UUID
  createdAt: number;
  date: string;
  
  // Execution Data
  instrument: string;
  side: 'Long' | 'Short';
  setupTag: string;
  sessionLabel: string;
  entryPrice?: number;
  stopLossPrice?: number;
  stopLossReason?: string;
  targetPrice?: number;
  
  // Outcome
  exitPrice?: number;
  pnl?: number;
  winLoss?: 'Win' | 'Loss' | 'Breakeven';
  confidenceScore: number; // 1-10
  notes?: string;

  // Media Linkage (Model A)
  clipId?: string; // Foreign key to clips.id
  clipStatus: 'none' | 'recording' | 'processing' | 'ready' | 'error';
}

// --- 2. CLIPS (Video Storage) ---
export interface Clip {
  id: string; // UUID
  tradeId: string; // Foreign Key
  blob: Blob; // Raw video data
  createdAt: number;
  
  // Metadata for FFmpeg
  durationSec: number;
  meta: {
    width: number;
    height: number;
    mimeType: string;
  };
  
  // Non-destructive Editing Instructions
  edits: {
    trimStartMs: number; // How much to cut from front
    trimEndMs: number;   // How much to cut from back
    blurRegions: Array<{ x: number, y: number, w: number, h: number, type: 'blur' | 'pixel' }>;
    speedFactor: number;
  };
}

// --- 3. SETTINGS (User Preferences) ---
export interface UserSettings {
  id: string; // Singleton: 'global'
  
  // Recorder Defaults
  defaultTrimStartMs: number;
  defaultTrimEndMs: number; // e.g. 2000 (2s)
  defaultTargetDurationSec: number; // e.g. 60s
  
  // Privacy Defaults
  autoBlurUrlBar: boolean;
  autoBlurTaskbar: boolean;
  
  // Export Defaults
  lastExportPreset: '9:16' | '16:9' | '4:5';
  
  // UI Defaults
  themeColor: string; // 'resolve-amber'
}

export interface Setting {
  key: string;
  value: string;
  updatedAt: string;
}

// --- 4. CHECKLIST (Pre-Trade) ---
export interface ChecklistItem {
  id?: number;
  text: string;
  order: number;
  isActive: boolean;
}

export class TradeJournalDB extends Dexie {
  trades!: Table<Trade>;
  clips!: Table<Clip>;
  settings!: Table<Setting>;
  checklist!: Table<ChecklistItem>;

  constructor() {
    super('TradeJournalDB');
    
    this.version(2).stores({
      trades: '++id, createdAt, instrument, setupTag, clipStatus, date', 
      clips: 'id, tradeId, createdAt',
      settings: 'id',
      checklist: '++id, order'
    });

    this.version(3).stores({
      trades: 'id, createdAt, date, instrument, setupTag, clipStatus, clipId, stopLossPrice, stopLossReason, confidenceScore',
      clips: 'id, tradeId, createdAt',
      settings: 'id',
      checklist: '++id, order'
    }).upgrade(async (tx) => {
      const tradesTable = tx.table('trades');
      const trades = await tradesTable.toArray();
      const updates = trades
        .map((trade) => {
          if (!trade.date && trade.createdAt) {
            return tradesTable.update(trade.id, {
              date: new Date(trade.createdAt).toISOString().slice(0, 10)
            });
          }
          return undefined;
        })
        .filter(Boolean);
      await Promise.all(updates);
    });

    this.version(4).stores({
      trades: 'id, createdAt, date, instrument, setupTag, clipStatus, clipId, stopLossPrice, stopLossReason, confidenceScore',
      clips: 'id, tradeId, createdAt',
      settings: 'key',
      checklist: '++id, order'
    }).upgrade(async (tx) => {
      const settingsTable = tx.table('settings');
      const existing = await settingsTable.toArray();
      const migrated: Setting[] = [];

      for (const setting of existing) {
        const asRecord = setting as { key?: unknown; value?: unknown; updatedAt?: unknown; id?: unknown };
        if (typeof asRecord.key === 'string') {
          migrated.push({
            key: asRecord.key,
            value: typeof asRecord.value === 'string' ? asRecord.value : JSON.stringify(asRecord.value ?? {}),
            updatedAt: typeof asRecord.updatedAt === 'string' ? asRecord.updatedAt : new Date().toISOString()
          });
          continue;
        }

        if (asRecord.id === 'global') {
          const { id, ...rest } = setting as Record<string, unknown>;
          migrated.push({
            key: 'global',
            value: JSON.stringify(rest),
            updatedAt: new Date().toISOString()
          });
        }
      }

      await settingsTable.clear();
      if (migrated.length > 0) {
        await settingsTable.bulkAdd(migrated);
      }
    });
  }
}

export const db = new TradeJournalDB();
