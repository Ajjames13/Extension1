import Dexie, { Table } from 'dexie';

// --- 1. TRADES (Journaling Core) ---
export interface Trade {
  id?: string; // UUID
  createdAt: number;
  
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
  settings!: Table<UserSettings>;
  checklist!: Table<ChecklistItem>;

  constructor() {
    super('TradeJournalDB');
    
    this.version(2).stores({
      trades: '++id, createdAt, instrument, setupTag, clipStatus, date', 
      clips: 'id, tradeId, createdAt',
      settings: 'id',
      checklist: '++id, order'
    });
  }
}

export const db = new TradeJournalDB();