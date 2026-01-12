import React, { useState, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../storage/db';
import { TerminalButton } from '../ui/TerminalButton';
import { TerminalInput } from '../ui/TerminalInput';

export const ChecklistEditor: React.FC = () => {
  // 1. Data: Fetch all checklist items, sorted by order
  const items = useLiveQuery(() => db.checklist.orderBy('order').toArray());

  const CHECKLIST_STATE_KEY = 'extension1_checklist_state';
  const CHECKLIST_COMPLETE_KEY = 'extension1_checklist_date';

  const getTodayString = () => new Date().toISOString().split('T')[0];

  // 2. State: Local selection for the current trade session
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [isChecklistComplete, setIsChecklistComplete] = useState(false);
  
  // 3. State: Edit Mode toggles the management UI
  const [isEditMode, setIsEditMode] = useState(false);
  const [newItemText, setNewItemText] = useState('');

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
      setSelectedIds(next);
    } catch (error) {
      console.warn('Unable to parse checklist state.', error);
    }
  }, []);

  useEffect(() => {
    if (!items) return;
    const validIds = new Set(items.map((item) => item.id).filter(Boolean) as number[]);
    setSelectedIds((prev) => {
      const next = new Set<number>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
      });
      return next;
    });
  }, [items]);

  const persistSelection = (next: Set<number>) => {
    const today = getTodayString();
    localStorage.setItem(
      CHECKLIST_STATE_KEY,
      JSON.stringify({ date: today, selectedIds: Array.from(next) })
    );
  };

  // Handlers
  const toggleSelection = (id: number) => {
    if (isEditMode) return; // Prevent toggling while editing
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
    persistSelection(next);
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

  const allSelected = items && items.length > 0 && items.every(i => i.id && selectedIds.has(i.id));
  const readyCount = useMemo(() => selectedIds.size, [selectedIds]);

  const handleMarkComplete = () => {
    const today = getTodayString();
    localStorage.setItem(CHECKLIST_COMPLETE_KEY, today);
    setIsChecklistComplete(true);
  };

  const handleResetChecklist = () => {
    localStorage.removeItem(CHECKLIST_COMPLETE_KEY);
    setIsChecklistComplete(false);
    const cleared = new Set<number>();
    setSelectedIds(cleared);
    persistSelection(cleared);
  };

  return (
    <div className="flex flex-col gap-4 p-4 bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
      {/* Header Bar */}
      <div className="flex justify-between items-center border-b border-[var(--border-subtle)] pb-2">
        <h3 className="text-sm font-bold text-[var(--text-secondary)] uppercase tracking-widest font-inter">
          Pre-Trade Checklist
        </h3>
        <div className="flex gap-2 items-center">
          {!isEditMode && (
             <span className="text-xs font-mono-terminal text-[var(--text-muted)]">
               {readyCount}/{items?.length || 0} READY
             </span>
          )}
          <button 
            onClick={() => setIsEditMode(!isEditMode)}
            className="text-[10px] font-mono-terminal text-[var(--accent-primary)] hover:underline uppercase"
          >
            {isEditMode ? '[DONE]' : '[EDIT]'}
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex flex-col gap-3">
        
        {/* EXECUTION MODE: Grid of buttons */}
        {!isEditMode && (
          <div className="grid grid-cols-2 gap-2">
            {items?.map((item) => {
              const isSelected = item.id && selectedIds.has(item.id);
              return (
                <button
                  key={item.id}
                  onClick={() => item.id && toggleSelection(item.id)}
                  className={`
                    px-3 py-3 text-xs font-medium text-left transition-all duration-200 border relative overflow-hidden
                    ${isSelected 
                      ? 'border-[var(--accent-primary)] text-[var(--text-primary)] bg-[var(--accent-glow)] shadow-[0_0_15px_rgba(217,119,6,0.1)]' 
                      : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:border-[var(--text-secondary)]'}
                  `}
                >
                  {/* Glowing Indicator Line on Left */}
                  {isSelected && (
                    <div className="absolute left-0 top-0 bottom-0 w-[3px] bg-[var(--accent-primary)] shadow-[0_0_8px_var(--accent-primary)]" />
                  )}
                  <span className={isSelected ? 'ml-1' : ''}>{item.text}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* EDIT MODE: List with Delete + Add Input */}
        {isEditMode && (
          <div className="flex flex-col gap-2 animate-in fade-in duration-200">
            {items?.map((item) => (
              <div key={item.id} className="flex justify-between items-center p-2 bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)]">
                <span className="text-xs font-mono-terminal text-[var(--text-primary)]">{item.text}</span>
                <TerminalButton 
                  variant="danger" 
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
              <TerminalButton onClick={addItem} size="md">
                ADD
              </TerminalButton>
            </div>
          </div>
        )}
      </div>

      {/* Footer: System Status */}
      {isChecklistComplete && !isEditMode && (
        <div className="mt-1 text-center">
          <div className="text-[10px] font-mono-terminal text-[var(--success-green)]">
            CHECKLIST COMPLETE FOR TODAY
          </div>
          <button
            type="button"
            onClick={handleResetChecklist}
            className="text-[10px] font-mono-terminal text-[var(--text-muted)] hover:text-white"
          >
            Reset for today
          </button>
        </div>
      )}

      {!isEditMode && allSelected && items && items.length > 0 && (
        <div className="mt-1 text-center">
          <span className="text-xs font-mono-terminal text-[var(--success-green)] animate-pulse bg-[rgba(16,185,129,0.1)] px-2 py-1 border border-[var(--success-green)]">
             SYSTEM READY FOR EXECUTION 
          </span>
          {!isChecklistComplete && (
            <div className="mt-2">
              <TerminalButton onClick={handleMarkComplete} size="sm">
                Confirm Checklist Complete
              </TerminalButton>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
