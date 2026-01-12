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
import "./SettingsPage.css";

const createId = () =>
  `question-${Date.now()}-${Math.random().toString(16).slice(2)}`;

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

  const indexedDbVersion = useMemo(() => db.verno, []);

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
        <div className="settings-page__section">
          <h3>Recorder defaults</h3>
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
              <label>Target duration (sec)</label>
              <input
                type="number"
                value={userSettings.defaultTargetDurationSec}
                onChange={(event) =>
                  updateUserSetting("defaultTargetDurationSec", Number(event.target.value) || 0)
                }
              />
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
          <div className="settings-page__row">
            <div className="settings-page__field">
              <label>Export preset</label>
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
            <div className="settings-page__field">
              <label>Theme</label>
              <input
                type="text"
                value={userSettings.themeColor}
                onChange={(event) => updateUserSetting("themeColor", event.target.value)}
              />
            </div>
          </div>
        </div>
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
