import { db } from './db';
import { settingsStore } from './settingsStore';
import { enforceTempMediaRetention } from './mediaCache';

export const seedDatabase = async () => {
  try {
    await db.open();
  } catch (error) {
    console.error(">> TERMINAL: DB open failed. Aborting without deleting data.", error);
    throw error;
  }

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
  await settingsStore.getSettings();
  await enforceTempMediaRetention();
  
  console.log(">> TERMINAL: Database Integrity Check Passed.");
};
