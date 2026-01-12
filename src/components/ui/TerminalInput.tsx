import React from 'react';

interface TerminalInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

export const TerminalInput: React.FC<TerminalInputProps> = ({ label, className, ...props }) => {
  return (
    <div className="flex flex-col gap-1 w-full">
      {label && (
        <label className="text-xs text-[var(--text-secondary)] font-mono-terminal uppercase tracking-wider">
          {label}
        </label>
      )}
      <input
        className={`
          bg-transparent 
          text-[var(--text-primary)] 
          font-mono-terminal 
          border-b border-[var(--border-subtle)] 
          py-2 
          focus:outline-none 
          focus:border-[var(--accent-primary)] 
          focus:bg-[var(--bg-surface)]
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
