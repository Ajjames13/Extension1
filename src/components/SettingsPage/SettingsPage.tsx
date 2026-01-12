import { useEffect, useMemo, useState } from "react";
import { ChecklistEditor } from "../ChecklistEditor/ChecklistEditor";
import {
  ReflectionQuestion,
  getReflectionQuestions,
  saveReflectionQuestions
} from "../../storage/reflectionQuestionsStore";
import { db, UserSettings } from "../../storage/db";
import { settingsStore } from "../../storage/settingsStore";
import {
  DEFAULT_POPUP_PREFERENCES,
  PopupPreferences,
  getPopupPreferences,
  savePopupPreferences
} from "../../storage/popupPreferencesStore";
import {
  getLibraryEntry,
  getLibraryPermissionState,
  isFileSystemAccessSupported,
  requestLibraryEntry
} from "../../storage/libraryStore";
import { updateTradeRecord } from "../../storage/tradeStore";
import "./SettingsPage.css";

const createId = () =>
  `question-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const CAPTION_FIELDS = [
  { key: "instrument", label: "Instrument" },
  { key: "setupTag", label: "Setup Tag" },
  { key: "sessionLabel", label: "Session" },
  { key: "side", label: "Side" },
  { key: "confidenceScore", label: "Confidence" },
  { key: "notes", label: "Notes" },
  { key: "pnl", label: "PnL" },
  { key: "winLoss", label: "Outcome" }
];

export const SettingsPage = () => {
  const [questions, setQuestions] = useState<ReflectionQuestion[]>([]);
  const [newLabel, setNewLabel] = useState("");
  const [newPlaceholder, setNewPlaceholder] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [checklistBlocking, setChecklistBlocking] = useState(false);
  const [popupPreferences, setPopupPreferences] = useState<PopupPreferences>(
    DEFAULT_POPUP_PREFERENCES
  );
  const [userSettings, setUserSettings] = useState<UserSettings | null>(null);
  const [libraryStatus, setLibraryStatus] = useState<
    "checking" | "missing" | "needs_permission" | "ready" | "unsupported"
  >("checking");
  const [libraryName, setLibraryName] = useState<string | null>(null);
  const [cacheSummary, setCacheSummary] = useState({ count: 0, sizeBytes: 0 });
  const [isClearingCache, setIsClearingCache] = useState(false);

  const indexedDbVersion = useMemo(() => db.verno, []);

  const loadStorageStatus = async () => {
    if (!isFileSystemAccessSupported()) {
      setLibraryStatus("unsupported");
      setLibraryName(null);
    } else {
      const entry = await getLibraryEntry();
      if (!entry) {
        setLibraryStatus("missing");
        setLibraryName(null);
      } else {
        const permission = await getLibraryPermissionState(entry);
        setLibraryStatus(permission === "granted" || permission === "unknown" ? "ready" : "needs_permission");
        setLibraryName(entry.name || "Library");
      }
    }

    const all = await db.tempMedia.toArray();
    const sizeBytes = all.reduce((sum, item) => sum + (item.sizeBytes || 0), 0);
    setCacheSummary({ count: all.length, sizeBytes });
  };

  useEffect(() => {
    let isMounted = true;

    const load = async () => {
      const template = await getReflectionQuestions();
      const blockingSetting = await db.settings.get("checklistBlocking");
      const popupPrefs = await getPopupPreferences();
      const settings = await settingsStore.getSettings();
      
      if (isMounted) {
        setQuestions(template);
        setChecklistBlocking(blockingSetting?.value === "true");
        setPopupPreferences(popupPrefs);
        setUserSettings(settings);
      }
      if (isMounted) {
        await loadStorageStatus();
      }
    };

    load();

    return () => {
      isMounted = false;
    };
  }, []);

  const handleQuestionChange = (
    id: string,
    field: "label" | "placeholder",
    value: string
  ) => {
    setQuestions((prev) =>
      prev.map((question) =>
        question.id === id ? { ...question, [field]: value } : question
      )
    );
  };

  const handleAdd = () => {
    if (!newLabel.trim()) {
      return;
    }
    setQuestions((prev) => [
      ...prev,
      {
        id: createId(),
        label: newLabel.trim(),
        placeholder: newPlaceholder.trim() || "Add your answer"
      }
    ]);
    setNewLabel("");
    setNewPlaceholder("");
  };

  const handleRemove = (id: string) => {
    setQuestions((prev) => prev.filter((question) => question.id !== id));
  };

  const handleMove = (index: number, direction: "up" | "down") => {
    setQuestions((prev) => {
      const next = [...prev];
      const target = direction === "up" ? index - 1 : index + 1;
      if (target < 0 || target >= next.length) {
        return prev;
      }
      const [removed] = next.splice(index, 1);
      next.splice(target, 0, removed);
      return next;
    });
  };

  const handleSave = async () => {
    setIsSaving(true);
    setStatusMessage(null);
    try {
      const trimmed = questions
        .map((question) => ({
          ...question,
          label: question.label.trim(),
          placeholder: question.placeholder.trim()
        }))
        .filter((question) => question.label && question.placeholder);
      
      await saveReflectionQuestions(trimmed);
      await savePopupPreferences(popupPreferences);
      
      // Save checklist blocking setting
      const updatedAt = new Date().toISOString();
      await db.settings.put({
        key: "checklistBlocking",
        value: String(checklistBlocking),
        updatedAt
      });

      if (userSettings) {
        await settingsStore.updateSettings(userSettings);
      }

      setStatusMessage("Settings saved.");
    } catch {
      setStatusMessage("Unable to save settings.");
    } finally {
      setIsSaving(false);
    }
  };

  const updateUserSetting = <K extends keyof UserSettings>(
    key: K,
    value: UserSettings[K]
  ) => {
    setUserSettings((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const toggleCaptionDefault = (key: string) => {
    if (!userSettings) return;
    const current = userSettings.defaultCaptionFields || [];
    const next = current.includes(key)
      ? current.filter((item) => item !== key)
      : [...current, key];
    updateUserSetting("defaultCaptionFields", next);
  };

  const handleReconnectLibrary = async () => {
    setStatusMessage(null);
    if (!isFileSystemAccessSupported()) {
      setLibraryStatus("unsupported");
      setStatusMessage("File system access is not supported in this browser.");
      return;
    }
    try {
      const entry = await requestLibraryEntry();
      if (!entry) {
        setStatusMessage("Library selection canceled.");
        return;
      }
      await loadStorageStatus();
      setStatusMessage(`Library connected: ${entry.name}`);
    } catch {
      setStatusMessage("Unable to connect library.");
    }
  };

  const handleClearCache = async () => {
    const confirmed = window.confirm(
      "This clears TEMP media cache. TEMP media may be lost. Continue?"
    );
    if (!confirmed) return;
    setIsClearingCache(true);
    setStatusMessage(null);
    try {
      await db.tempMedia.clear();
      const tempTrades = await db.trades.where("media_state").equals("temp").toArray();
      await Promise.all(
        tempTrades.map((trade) =>
          updateTradeRecord(
            trade.id,
            { media_state: "expired", temp_media_key: undefined },
            "MEDIA_UPDATED"
          )
        )
      );
      await loadStorageStatus();
      setStatusMessage("TEMP cache cleared.");
    } catch {
      setStatusMessage("Unable to clear TEMP cache.");
    } finally {
      setIsClearingCache(false);
    }
  };

  const handleClearData = async () => {
    const confirmed = window.confirm(
      "This will permanently delete all local data. Continue?"
    );
    if (!confirmed) {
      return;
    }
    setIsClearing(true);
    setStatusMessage(null);
    try {
      await db.delete();
      setStatusMessage("Local data cleared. Reloading...");
      window.location.reload();
    } catch {
      setStatusMessage("Unable to clear local data.");
    } finally {
      setIsClearing(false);
    }
  };

  return (
    <section className="settings-page">
      <header>
        <h2>Settings</h2>
        <p>Manage templates and local data for the extension.</p>
      </header>

      <div className="settings-page__section">
        <h3>Checklist Configuration</h3>
        <label className="settings-page__toggle" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <input
            type="checkbox"
            checked={checklistBlocking}
            onChange={(e) => setChecklistBlocking(e.target.checked)}
          />
          Block new reflections until daily checklist is complete
        </label>
      </div>

      <div className="settings-page__section">
        <h3>Popup layout</h3>
        <div className="settings-page__row">
          <div className="settings-page__field">
            <label>Default tab</label>
            <select
              value={popupPreferences.defaultTab}
              onChange={(event) =>
                setPopupPreferences((prev) => ({
                  ...prev,
                  defaultTab: event.target.value as PopupPreferences["defaultTab"]
                }))
              }
            >
              <option value="EXECUTE">EXECUTE</option>
              <option value="PREP">PREP</option>
            </select>
          </div>
        </div>
        <label className="settings-page__toggle">
          <input
            type="checkbox"
            checked={popupPreferences.showChecklistInExecute}
            onChange={(event) =>
              setPopupPreferences((prev) => ({
                ...prev,
                showChecklistInExecute: event.target.checked
              }))
            }
          />
          Show checklist in Execute mode
        </label>
        <label className="settings-page__toggle">
          <input
            type="checkbox"
            checked={popupPreferences.compactMode}
            onChange={(event) =>
              setPopupPreferences((prev) => ({
                ...prev,
                compactMode: event.target.checked
              }))
            }
          />
          Compact popup layout
        </label>
      </div>

      {userSettings && (
        <>
          <details className="settings-page__section">
            <summary>Export defaults</summary>
            <div className="settings-page__row">
              <div className="settings-page__field">
                <label>Final Video Length (sec)</label>
                <input
                  type="number"
                  value={userSettings.defaultTargetDurationSec}
                  onChange={(event) =>
                    updateUserSetting("defaultTargetDurationSec", Number(event.target.value) || 0)
                  }
                />
              </div>
              <div className="settings-page__field">
                <label>Aspect ratio preset</label>
                <select
                  value={userSettings.lastExportPreset}
                  onChange={(event) =>
                    updateUserSetting(
                      "lastExportPreset",
                      event.target.value as UserSettings["lastExportPreset"]
                    )
                  }
                >
                  <option value="9:16">9:16</option>
                  <option value="16:9">16:9</option>
                  <option value="4:5">4:5</option>
                </select>
              </div>
            </div>
            <label className="settings-page__toggle">
              <input
                type="checkbox"
                checked={userSettings.autoBlurUrlBar}
                onChange={(event) =>
                  updateUserSetting("autoBlurUrlBar", event.target.checked)
                }
              />
              Auto blur URL bar
            </label>
            <label className="settings-page__toggle">
              <input
                type="checkbox"
                checked={userSettings.autoBlurTaskbar}
                onChange={(event) =>
                  updateUserSetting("autoBlurTaskbar", event.target.checked)
                }
              />
              Auto blur taskbar
            </label>
          </details>

          <details className="settings-page__section">
            <summary>Captions defaults</summary>
            <div className="settings-page__row">
              <div className="settings-page__field">
                <label>Default caption fields</label>
                <div className="grid grid-cols-2 gap-2">
                  {CAPTION_FIELDS.map((field) => (
                    <label key={field.key} className="settings-page__toggle">
                      <input
                        type="checkbox"
                        checked={userSettings.defaultCaptionFields?.includes(field.key)}
                        onChange={() => toggleCaptionDefault(field.key)}
                      />
                      {field.label}
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </details>

          <details className="settings-page__section">
            <summary>Storage status</summary>
            <div className="settings-page__row">
              <div className="settings-page__field">
                <label>Library</label>
                <div className="text-sm">
                  {libraryStatus === "ready"
                    ? `Connected (${libraryName || "Library"})`
                    : libraryStatus === "needs_permission"
                      ? "Permission required"
                      : libraryStatus === "missing"
                        ? "Not set (export required to set)"
                        : libraryStatus === "unsupported"
                          ? "Not supported in this browser"
                        : "Checking..."}
                </div>
              </div>
              <div className="settings-page__field">
                <label>TEMP cache</label>
                <div className="text-sm">
                  {cacheSummary.count} items · {(cacheSummary.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                </div>
              </div>
            </div>
            {libraryStatus === "unsupported" && (
              <div className="text-xs text-[var(--danger-red)] font-mono-terminal">
                File System Access API unavailable. Export requires a supported desktop browser.
              </div>
            )}
            <div className="settings-page__row">
              <button
                type="button"
                onClick={handleReconnectLibrary}
                disabled={libraryStatus === "unsupported"}
              >
                Reconnect library
              </button>
              <button
                type="button"
                onClick={handleClearCache}
                disabled={isClearingCache}
              >
                {isClearingCache ? "Clearing..." : "Clear TEMP cache"}
              </button>
            </div>
          </details>

          <details className="settings-page__section">
            <summary>Recorder defaults</summary>
            <div className="settings-page__row">
              <div className="settings-page__field">
                <label>Trim start (ms)</label>
                <input
                  type="number"
                  value={userSettings.defaultTrimStartMs}
                  onChange={(event) =>
                    updateUserSetting("defaultTrimStartMs", Number(event.target.value) || 0)
                  }
                />
              </div>
              <div className="settings-page__field">
                <label>Trim end (ms)</label>
                <input
                  type="number"
                  value={userSettings.defaultTrimEndMs}
                  onChange={(event) =>
                    updateUserSetting("defaultTrimEndMs", Number(event.target.value) || 0)
                  }
                />
              </div>
              <div className="settings-page__field">
                <label>Theme</label>
                <input
                  type="text"
                  value={userSettings.themeColor}
                  onChange={(event) => updateUserSetting("themeColor", event.target.value)}
                />
              </div>
            </div>
          </details>
        </>
      )}

      <div className="settings-page__section">
        <div className="settings-page__section-header">
          <h3>Reflection questions</h3>
          <button type="button" onClick={handleSave} disabled={isSaving}>
            {isSaving ? "Saving..." : "Save settings"}
          </button>
        </div>
        <div className="settings-page__questions">
          {questions.map((question, index) => (
            <div key={question.id} className="settings-page__question">
              <input
                type="text"
                value={question.label}
                placeholder="Question label"
                onChange={(event) =>
                  handleQuestionChange(question.id, "label", event.target.value)
                }
              />
              <input
                type="text"
                value={question.placeholder}
                placeholder="Placeholder"
                onChange={(event) =>
                  handleQuestionChange(
                    question.id,
                    "placeholder",
                    event.target.value
                  )
                }
              />
              <div className="settings-page__question-actions">
                <button type="button" onClick={() => handleMove(index, "up")}>
                  Up
                </button>
                <button type="button" onClick={() => handleMove(index, "down")}>
                  Down
                </button>
                <button type="button" onClick={() => handleRemove(question.id)}>
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="settings-page__question-new">
          <input
            type="text"
            value={newLabel}
            placeholder="New question label"
            onChange={(event) => setNewLabel(event.target.value)}
          />
          <input
            type="text"
            value={newPlaceholder}
            placeholder="New question placeholder"
            onChange={(event) => setNewPlaceholder(event.target.value)}
          />
          <button type="button" onClick={handleAdd}>
            Add question
          </button>
        </div>
      </div>

      <div className="settings-page__section">
        <h3>Checklist template</h3>
        <ChecklistEditor />
      </div>

      <div className="settings-page__section settings-page__danger">
        <div>
          <h3>Danger zone</h3>
          <p>Clear all local data stored in IndexedDB.</p>
        </div>
        <button type="button" onClick={handleClearData} disabled={isClearing}>
          {isClearing ? "Clearing..." : "Clear local data"}
        </button>
      </div>

      <footer className="settings-page__footer">
        <span>IndexedDB version: {indexedDbVersion}</span>
        {statusMessage ? <span>{statusMessage}</span> : null}
      </footer>
    </section>
  );
};
