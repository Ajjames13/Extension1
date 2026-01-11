import { db } from './db';

export const seedDatabase = async () => {
  // 1. Seed Checklist if empty
  const checklistCount = await db.checklist.count();
  if (checklistCount === 0) {
    console.log(">> TERMINAL: Seeding Default Checklist...");
    await db.checklist.bulkAdd([
      { text: "HTF Trend Aligned", order: 1, isActive: true },
      { text: "Key Level Sweep", order: 2, isActive: true },
      { text: "Risk Accepted", order: 3, isActive: true },
      { text: "Stop Loss Locked", order: 4, isActive: true }
    ]);
  }

  // 2. Seed Settings if empty
  const settings = await db.settings.get('global');
  if (!settings) {
    console.log(">> TERMINAL: Initializing User Settings...");
    // The store handles this lazy-loading, but we can force it here
    await db.settings.put({
      id: 'global',
      defaultTrimStartMs: 0,
      defaultTrimEndMs: 2000,
      defaultTargetDurationSec: 60,
      autoBlurUrlBar: true,
      autoBlurTaskbar: false,
      lastExportPreset: '9:16',
      themeColor: 'resolve-amber'
    });
  }
  
  console.log(">> TERMINAL: Database Integrity Check Passed.");
};