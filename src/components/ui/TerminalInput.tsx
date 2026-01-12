import React from 'react';

interface TerminalInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

export const TerminalInput: React.FC<TerminalInputProps> = ({ label, className, ...props }) => {
  return (
    <div className="flex flex-col gap-1 w-full">
      {label && (
        <label className="text-[12px] font-medium text-[var(--text-secondary)]">
          {label}
        </label>
      )}
      <input
        className={`
          bg-[var(--bg-input)] 
          text-[var(--text-primary)] 
          border border-transparent 
          rounded-[6px]
          px-3 py-2 
          focus:outline-none 
          focus:border-[var(--border-focus)] 
          focus:bg-[var(--bg-input)]
          placeholder-[var(--text-muted)]
          transition-colors
          w-full
          disabled:opacity-60
          disabled:cursor-not-allowed
          ${className || ''}
        `}
        autoComplete="off"
        {...props}
      />
    </div>
  );
};
