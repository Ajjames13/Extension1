import React, { useState, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../storage/db';
import { TerminalButton } from '../ui/TerminalButton';
import { TerminalInput } from '../ui/TerminalInput';

interface ChecklistEditorProps {
  allowEdit?: boolean;
  selectedIds?: Set<number>;
  onSelectionChange?: (selected: Set<number>) => void;
  onReadyChange?: (ready: boolean) => void;
}

export const ChecklistEditor: React.FC<ChecklistEditorProps> = ({
  allowEdit = true,
  selectedIds: selectedIdsProp,
  onSelectionChange,
  onReadyChange
}) => {
  // 1. Data: Fetch all checklist items, sorted by order
  const items = useLiveQuery(() => db.checklist.orderBy('order').toArray());

  const CHECKLIST_STATE_KEY = 'extension1_checklist_state';
  const CHECKLIST_COMPLETE_KEY = 'extension1_checklist_date';

  const getTodayString = () => new Date().toISOString().split('T')[0];

  // 2. State: Local selection for the current trade session
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [isChecklistComplete, setIsChecklistComplete] = useState(false);
  const effectiveSelectedIds = selectedIdsProp ?? selectedIds;
  
  // 3. State: Edit Mode toggles the management UI
  const [isEditMode, setIsEditMode] = useState(false);
  const [newItemText, setNewItemText] = useState('');
  const isEditing = allowEdit && isEditMode;
  const requiredItems = useMemo(
    () => items?.filter((item) => item.isActive !== false) ?? [],
    [items]
  );
  const readyCount = useMemo(() => {
    return requiredItems.reduce((count, item) => {
      if (item.id && effectiveSelectedIds.has(item.id)) return count + 1;
      return count;
    }, 0);
  }, [effectiveSelectedIds, requiredItems]);
  const allSelected = requiredItems.length > 0 && readyCount === requiredItems.length;

  const persistSelection = (next: Set<number>) => {
    const today = getTodayString();
    localStorage.setItem(
      CHECKLIST_STATE_KEY,
      JSON.stringify({ date: today, selectedIds: Array.from(next) })
    );
  };

  const updateSelection = (next: Set<number>, shouldPersist = true) => {
    if (selectedIdsProp === undefined) {
      setSelectedIds(next);
    }
    onSelectionChange?.(next);
    if (shouldPersist) {
      persistSelection(next);
    }
  };

  const isSameSelection = (next: Set<number>, current: Set<number>) => {
    if (next.size !== current.size) return false;
    for (const id of next) {
      if (!current.has(id)) return false;
    }
    return true;
  };

  // 4. Effect: Seed default data if empty (First use experience)
  useEffect(() => {
    const seedDefaults = async () => {
      const count = await db.checklist.count();
      if (count === 0) {
        await db.checklist.bulkAdd([
          { text: "HTF Trend Aligned", order: 0, isActive: true },
          { text: "Key Level Sweep", order: 1, isActive: true },
          { text: "Risk < 1% Account", order: 2, isActive: true },
          { text: "No News Event", order: 3, isActive: true }
        ]);
      }
    };
    seedDefaults();
  }, []);

  useEffect(() => {
    const today = getTodayString();
    const savedCompleteDate = localStorage.getItem(CHECKLIST_COMPLETE_KEY);
    setIsChecklistComplete(savedCompleteDate === today);

    const saved = localStorage.getItem(CHECKLIST_STATE_KEY);
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved) as { date: string; selectedIds: number[] };
      if (parsed.date !== today) {
        localStorage.removeItem(CHECKLIST_STATE_KEY);
        return;
      }
      const next = new Set(parsed.selectedIds);
      updateSelection(next, false);
    } catch (error) {
      console.warn('Unable to parse checklist state.', error);
    }
  }, []);

  useEffect(() => {
    if (!selectedIdsProp) return;
    persistSelection(selectedIdsProp);
  }, [selectedIdsProp]);

  useEffect(() => {
    if (!items) return;
    const validIds = new Set(items.map((item) => item.id).filter(Boolean) as number[]);
    const next = new Set<number>();
    effectiveSelectedIds.forEach((id) => {
      if (validIds.has(id)) next.add(id);
    });
    if (isSameSelection(next, effectiveSelectedIds)) return;
    updateSelection(next, true);
  }, [items, effectiveSelectedIds]);

  useEffect(() => {
    if (!isChecklistComplete) return;
    if (!allSelected) {
      localStorage.removeItem(CHECKLIST_COMPLETE_KEY);
      setIsChecklistComplete(false);
    }
  }, [allSelected, isChecklistComplete]);

  useEffect(() => {
    onReadyChange?.(allSelected);
  }, [allSelected, onReadyChange]);

  // Handlers
  const toggleSelection = (id: number) => {
    if (isEditing) return; // Prevent toggling while editing
    const next = new Set(effectiveSelectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    updateSelection(next, true);
  };

  const addItem = async () => {
    if (!newItemText.trim()) return;
    const currentMaxOrder = items && items.length > 0 ? items[items.length - 1].order : 0;
    await db.checklist.add({
      text: newItemText,
      order: currentMaxOrder + 1,
      isActive: true
    });
    setNewItemText('');
  };

  const deleteItem = async (id: number) => {
    await db.checklist.delete(id);
  };

  const handleMarkComplete = () => {
    if (!allSelected) return;
    const today = getTodayString();
    localStorage.setItem(CHECKLIST_COMPLETE_KEY, today);
    setIsChecklistComplete(true);
  };

  const handleResetChecklist = () => {
    localStorage.removeItem(CHECKLIST_COMPLETE_KEY);
    localStorage.removeItem(CHECKLIST_STATE_KEY);
    setIsChecklistComplete(false);
    updateSelection(new Set(), false);
  };

  return (
    <div className="flex flex-col gap-4 p-4 bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
      {/* Header Bar */}
      <div className="flex justify-between items-center border-b border-[var(--border-subtle)] pb-2">
        <h3 className="text-[13px] font-semibold text-[var(--text-secondary)] uppercase tracking-[0.08em] font-inter">
          Pre-Trade Checklist
        </h3>
        <div className="flex gap-2 items-center">
          {!isEditing && (
             <span className="text-xs font-mono-terminal text-[var(--text-muted)]">
               {readyCount}/{requiredItems.length || 0} READY
             </span>
          )}
          {allowEdit && (
            <button 
              onClick={() => setIsEditMode(!isEditMode)}
              className="text-[10px] font-mono-terminal text-[var(--nav-blue)] hover:text-[var(--text-primary)] uppercase tracking-[0.12em]"
            >
              {isEditMode ? '[DONE]' : '[EDIT]'}
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex flex-col gap-3">
        
        {/* EXECUTION MODE: Grid of buttons */}
        {!isEditing && (
          <div className="grid grid-cols-2 gap-2">
            {items?.map((item) => {
              const isSelected = item.id && effectiveSelectedIds.has(item.id);
              return (
                <button
                  key={item.id}
                  onClick={() => item.id && toggleSelection(item.id)}
                  className={`
                    px-3 py-3 text-xs font-medium text-left transition-colors duration-150 border relative overflow-hidden bg-[var(--bg-surface)]
                    ${isSelected 
                      ? 'border-[var(--border-focus)] text-[var(--text-primary)] bg-[var(--bg-input)]' 
                      : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:border-[var(--text-secondary)]'}
                  `}
                >
                  <span>{item.text}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* EDIT MODE: List with Delete + Add Input */}
        {isEditing && (
          <div className="flex flex-col gap-2 animate-in fade-in duration-150">
            {items?.map((item) => (
              <div key={item.id} className="flex justify-between items-center p-2 bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)]">
                <span className="text-xs font-mono-terminal text-[var(--text-primary)]">{item.text}</span>
                <TerminalButton 
                  variant="ghost" 
                  size="sm" 
                  onClick={() => item.id && deleteItem(item.id)}
                >
                  DEL
                </TerminalButton>
              </div>
            ))}
            
            <div className="flex gap-2 mt-2 pt-2 border-t border-[var(--border-subtle)]">
              <TerminalInput
                placeholder="New checklist item..."
                value={newItemText}
                onChange={(e) => setNewItemText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addItem()}
              />
              <TerminalButton onClick={addItem} size="md" variant="secondary">
                ADD
              </TerminalButton>
            </div>
          </div>
        )}
      </div>

      {/* Footer: System Status */}
      {!isEditMode && allSelected && items && items.length > 0 && (
        <div className="mt-1 text-center">
          <span className="text-xs font-mono-terminal text-[var(--text-secondary)] bg-[var(--bg-input)] px-2 py-1 border border-[var(--border-subtle)] uppercase tracking-[0.12em]">
             SYSTEM READY FOR EXECUTION 
          </span>
          {!isChecklistComplete && (
            <div className="mt-2">
              <TerminalButton onClick={handleMarkComplete} size="sm">
                Confirm Checklist Complete
              </TerminalButton>
            </div>
          )}
          {isChecklistComplete && (
            <div className="mt-2 flex flex-col items-center gap-1">
              <span className="text-[10px] font-mono-terminal text-[var(--text-muted)] uppercase tracking-[0.12em]">
                Checklist Complete Today
              </span>
              <TerminalButton onClick={handleResetChecklist} size="sm" variant="ghost">
                Reset Checklist
              </TerminalButton>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
