import { db, UserSettings } from "./db";

const DEFAULT_SETTINGS: UserSettings = {
  id: 'global',
  
  // Recorder: Aggressive trimming by default for fast content
  defaultTrimStartMs: 0,
  defaultTrimEndMs: 2000, // Discard last 2 seconds (Stop button click)
  defaultTargetDurationSec: 60, // Targeting Shorts/Reels
  
  // Privacy
  autoBlurUrlBar: true,
  autoBlurTaskbar: false,
  
  // Export
  lastExportPreset: '9:16',
  defaultCaptionFields: ['instrument', 'setupTag'],
  
  // UI
  themeColor: 'resolve-amber'
};

const SETTINGS_KEY = "global";

const parseSettings = (value?: string | null): UserSettings => {
  if (!value) {
    return DEFAULT_SETTINGS;
  }

  try {
    const parsed = JSON.parse(value) as Partial<UserSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed, id: SETTINGS_KEY };
  } catch {
    return DEFAULT_SETTINGS;
  }
};

export class SettingsStore {
  
  /**
   * loads settings, or seeds default if missing
   */
  async getSettings(): Promise<UserSettings> {
    const existing = await db.settings.get(SETTINGS_KEY);
    if (existing) {
      return parseSettings(existing.value);
    }
    
    // Seed defaults
    const updatedAt = new Date().toISOString();
    await db.settings.put({
      key: SETTINGS_KEY,
      value: JSON.stringify(DEFAULT_SETTINGS),
      updatedAt
    });
    return DEFAULT_SETTINGS;
  }

  /**
   * Updates specific keys
   */
  async updateSettings(changes: Partial<UserSettings>) {
    const current = await this.getSettings();
    const updated = { ...current, ...changes };
    const updatedAt = new Date().toISOString();
    await db.settings.put({
      key: SETTINGS_KEY,
      value: JSON.stringify(updated),
      updatedAt
    });
    return updated;
  }
}

export const settingsStore = new SettingsStore();
