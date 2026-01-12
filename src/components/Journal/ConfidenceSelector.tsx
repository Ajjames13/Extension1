import React from 'react';

interface ConfidenceSelectorProps {
  value: number;
  onChange: (val: number) => void;
  disabled?: boolean;
}

export const ConfidenceSelector: React.FC<ConfidenceSelectorProps> = ({ value, onChange, disabled }) => {
  return (
    <div className="flex flex-col gap-2 w-full mt-1">
      <label className="text-[12px] text-[var(--text-secondary)] font-medium uppercase tracking-[0.08em]">
        Confidence Level
      </label>
      
      <div className="flex w-full h-9 gap-1">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
          const isSelected = value === num;
          return (
            <button
              key={num}
              onClick={() => !disabled && onChange(num)}
              disabled={disabled}
              className={`
                flex-1 
                flex items-center justify-center 
                font-mono-terminal text-xs font-semibold 
                transition-colors
                border border-[var(--border-subtle)]
                hover:border-[var(--text-secondary)]
                ${isSelected ? 'text-[var(--text-primary)] bg-[var(--bg-input)] border-[var(--border-focus)]' : 'text-[var(--text-muted)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)]'}
                ${disabled ? 'opacity-60 cursor-not-allowed hover:border-[var(--border-subtle)]' : ''}
              `}
            >
              {num}
            </button>
          );
        })}
      </div>
      
      {/* Helper Text */}
      <div className="flex justify-between text-[10px] font-mono-terminal text-[var(--text-muted)] uppercase tracking-[0.12em]">
        <span>Low Quality</span>
        <span>A+ Setup</span>
      </div>
    </div>
  );
};
