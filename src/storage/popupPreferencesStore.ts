import { db, Setting } from "./db";

export type PopupPreferences = {
  defaultTab: "EXECUTE" | "PREP";
  showChecklistInExecute: boolean;
  compactMode: boolean;
};

export const DEFAULT_POPUP_PREFERENCES: PopupPreferences = {
  defaultTab: "EXECUTE",
  showChecklistInExecute: true,
  compactMode: false
};

const SETTINGS_KEY = "popupPreferences";

const parsePreferences = (value?: string | null): PopupPreferences => {
  if (!value) {
    return DEFAULT_POPUP_PREFERENCES;
  }

  try {
    const parsed = JSON.parse(value) as Partial<PopupPreferences>;
    const defaultTab =
      parsed.defaultTab === "PREP" || parsed.defaultTab === "EXECUTE"
        ? parsed.defaultTab
        : DEFAULT_POPUP_PREFERENCES.defaultTab;
    const showChecklistInExecute =
      typeof parsed.showChecklistInExecute === "boolean"
        ? parsed.showChecklistInExecute
        : DEFAULT_POPUP_PREFERENCES.showChecklistInExecute;
    const compactMode =
      typeof parsed.compactMode === "boolean"
        ? parsed.compactMode
        : DEFAULT_POPUP_PREFERENCES.compactMode;

    return { defaultTab, showChecklistInExecute, compactMode };
  } catch {
    return DEFAULT_POPUP_PREFERENCES;
  }
};

export const getPopupPreferences = async (): Promise<PopupPreferences> => {
  const setting = await db.settings.get(SETTINGS_KEY);
  return parsePreferences(setting?.value);
};

export const savePopupPreferences = async (
  preferences: PopupPreferences
): Promise<Setting> => {
  const updatedAt = new Date().toISOString();
  const value = JSON.stringify(preferences);
  await db.settings.put({ key: SETTINGS_KEY, value, updatedAt });
  return { key: SETTINGS_KEY, value, updatedAt };
};
