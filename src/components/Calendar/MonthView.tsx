import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, Trade } from '../../storage/db';
import { CalendarDay } from './CalendarDay';
import { DayDetail } from './DayDetail';
import { getDaysInMonth, getFirstDayOfMonth, isSameDay } from '../../shared/dateUtils';

export const MonthView: React.FC = () => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);

  const trades = useLiveQuery(() => db.trades.toArray());

  const getDayData = (day: number) => {
    if (!trades) return { pnl: 0, count: 0, items: [], hasClip: false };
    
    const targetDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), day);
    const dayTrades = trades.filter((t: Trade) => isSameDay(new Date(t.createdAt), targetDate));
    
    const pnl = dayTrades.reduce((acc: number, t: Trade) => acc + (t.pnl || 0), 0);
    const hasClip = dayTrades.some((t) => Boolean(t.clipId));
    return { pnl, count: dayTrades.length, items: dayTrades, hasClip };
  };

  const daysInMonth = getDaysInMonth(currentDate.getFullYear(), currentDate.getMonth());
  const startOffset = getFirstDayOfMonth(currentDate.getFullYear(), currentDate.getMonth());
  const today = new Date();

  return (
    <div className="flex flex-col h-full min-h-0 bg-[var(--bg-gunmetal)]">
       {/* Calendar Controls */}
       <div className="flex justify-between items-center mb-4 p-2 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)]">
         <h3 className="text-[13px] font-semibold text-[var(--text-primary)] uppercase tracking-[0.08em] pl-2">
           {currentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
         </h3>
         <div className="flex gap-1">
            <button 
              onClick={() => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1))} 
              className="px-3 py-1 bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] hover:text-[var(--nav-blue)] font-mono-terminal"
            >
               PREV
            </button>
            <button 
              onClick={() => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1))} 
              className="px-3 py-1 bg-[var(--bg-gunmetal)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] hover:text-[var(--nav-blue)] font-mono-terminal"
            >
               NEXT
            </button>
         </div>
       </div>

       {/* Weekday Header */}
       <div className="grid grid-cols-7 gap-px bg-[var(--border-subtle)] border border-[var(--border-subtle)]">
         {['SUN','MON','TUE','WED','THU','FRI','SAT'].map(d => (
           <div key={d} className="bg-[var(--bg-surface)] text-center text-[10px] font-semibold text-[var(--text-secondary)] py-2 uppercase tracking-[0.08em]">
             {d}
           </div>
         ))}
       </div>

       {/* Days Grid */}
       <div
         className="grid grid-cols-7 gap-px bg-[var(--border-subtle)] border border-[var(--border-subtle)] flex-1 min-h-0"
         style={{ gridTemplateRows: 'repeat(6, minmax(0, 1fr))' }}
       >
         {/* Empty Offset Slots */}
         {Array.from({ length: startOffset }).map((_, i) => (
           <div key={`empty-${i}`} className="bg-[var(--bg-gunmetal)]" />
         ))}

         {/* Actual Days */}
         {Array.from({ length: daysInMonth }).map((_, i) => {
           const dayNum = i + 1;
           const data = getDayData(dayNum);
           const thisDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), dayNum);

           return (
             <CalendarDay
               key={dayNum}
               day={dayNum}
               pnl={data.pnl}
               tradesCount={data.count}
               hasClip={data.hasClip}
               isToday={isSameDay(thisDate, today)}
               onClick={() => setSelectedDay(thisDate)}
             />
           );
         })}
       </div>

       {/* Drilldown Modal */}
       {selectedDay && (
         <DayDetail 
           dateStr={selectedDay.toLocaleDateString()}
           trades={getDayData(selectedDay.getDate()).items}
           onClose={() => setSelectedDay(null)}
         />
       )}
    </div>
  );
};
