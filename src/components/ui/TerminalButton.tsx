import React from 'react';

interface TerminalButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
}

export const TerminalButton: React.FC<TerminalButtonProps> = ({ 
  children, 
  variant = 'primary', 
  size = 'md',
  className,
  ...props 
}) => {
  const baseStyles = "font-mono-terminal font-medium transition-all active:translate-y-[1px] uppercase tracking-wide flex items-center justify-center";
  
  const sizeStyles = {
    sm: "px-2 py-1 text-xs",
    md: "px-4 py-2 text-sm"
  };

  const variants = {
    primary: "bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-border)]",
    secondary: "bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:border-[var(--text-secondary)] hover:text-[var(--text-primary)]",
    danger: "bg-[var(--danger-red)] text-white hover:opacity-90",
    ghost: "bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
  };

  return (
    <button className={`${baseStyles} ${sizeStyles[size]} ${variants[variant]} ${className || ''}`} {...props}>
      {children}
    </button>
  );
};