import React from 'react';

interface ConfidenceSelectorProps {
  value: number;
  onChange: (val: number) => void;
  disabled?: boolean;
}

export const ConfidenceSelector: React.FC<ConfidenceSelectorProps> = ({ value, onChange, disabled }) => {
  // Dynamic color calculation for the gradient
  // 1 = Red (Hue 0), 10 = Green (Hue 120 approx)
  const getBoxColor = (index: number) => {
    // Hue goes from 0 (red) to 120 (green)
    const hue = (index - 1) * 12; 
    return `hsl(${hue}, 85%, 45%)`;
  };

  return (
    <div className="flex flex-col gap-2 w-full mt-1">
      <label className="text-xs text-[var(--text-secondary)] font-mono-terminal uppercase tracking-wider">
        Confidence Level
      </label>
      
      <div className="flex w-full h-9 gap-1">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
          const isSelected = value === num;
          const bgStyle = isSelected 
            ? { backgroundColor: getBoxColor(num), borderColor: getBoxColor(num) }
            : {};

          return (
            <button
              key={num}
              onClick={() => !disabled && onChange(num)}
              disabled={disabled}
              style={bgStyle}
              className={`
                flex-1 
                flex items-center justify-center 
                font-mono-terminal text-xs font-bold 
                transition-all duration-200
                border border-[var(--border-subtle)]
                hover:border-[var(--text-secondary)]
                ${isSelected ? 'text-black scale-105 shadow-md z-10' : 'text-[var(--text-muted)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)]'}
                ${disabled ? 'opacity-60 cursor-not-allowed hover:border-[var(--border-subtle)]' : ''}
              `}
            >
              {num}
            </button>
          );
        })}
      </div>
      
      {/* Helper Text */}
      <div className="flex justify-between text-[10px] font-mono-terminal text-[var(--text-muted)] uppercase">
        <span>Low Quality</span>
        <span>A+ Setup</span>
      </div>
    </div>
  );
};
