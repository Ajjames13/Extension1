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
  const baseStyles = "font-inter font-semibold transition-colors uppercase tracking-[0.08em] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed";
  
  const sizeStyles = {
    sm: "px-2 py-1 text-xs",
    md: "px-4 py-2 text-sm"
  };

  const variants = {
    primary: "bg-[var(--accent-primary)] text-[#111417] hover:bg-[var(--accent-border)]",
    secondary: "bg-transparent text-[var(--nav-blue)] border border-[var(--border-subtle)] hover:border-[var(--nav-blue)] hover:bg-[rgba(58,110,165,0.08)]",
    danger: "bg-[var(--danger-red)] text-white hover:opacity-90",
    ghost: "bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
  };

  return (
    <button className={`${baseStyles} ${sizeStyles[size]} ${variants[variant]} ${className || ''}`} {...props}>
      {children}
    </button>
  );
};
