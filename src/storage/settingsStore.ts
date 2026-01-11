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
  
  // UI
  themeColor: 'resolve-amber'
};

export class SettingsStore {
  
  /**
   * loads settings, or seeds default if missing
   */
  async getSettings(): Promise<UserSettings> {
    const existing = await db.settings.get('global');
    if (existing) {
      return { ...DEFAULT_SETTINGS, ...existing }; // Merge in case of new fields
    }
    
    // Seed defaults
    await db.settings.add(DEFAULT_SETTINGS);
    return DEFAULT_SETTINGS;
  }

  /**
   * Updates specific keys
   */
  async updateSettings(changes: Partial<UserSettings>) {
    const current = await this.getSettings();
    const updated = { ...current, ...changes };
    await db.settings.put(updated);
    return updated;
  }
}

export const settingsStore = new SettingsStore();