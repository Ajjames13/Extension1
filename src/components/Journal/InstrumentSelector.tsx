import React, { useState, useEffect, useRef } from 'react';
import { TerminalInput } from '../ui/TerminalInput';
// Import the ORIGINAL data source (Record<string, Contract>)
import { FUTURES_INFO } from '../../shared/futuresinfo'; 

interface InstrumentSelectorProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  onBlur?: () => void;
}

export const InstrumentSelector: React.FC<InstrumentSelectorProps> = ({ value, onChange, disabled, onBlur }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [filtered, setFiltered] = useState<any[]>([]);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (disabled) {
      setIsOpen(false);
    }
  }, [disabled]);

  // Convert the Record object to an Array for filtering
  const allContracts = React.useMemo(() => Object.values(FUTURES_INFO), []);

  // Close dropdown if clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [wrapperRef]);

  const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (disabled) return;
    const text = e.target.value.toUpperCase();
    
    // 1. Update parent immediately (No friction - allows custom values)
    onChange(text);
    
    // 2. Filter logic for suggestions
    if (text) {
      const matches = allContracts.filter(c => 
        c.symbol.includes(text) || c.name.toUpperCase().includes(text)
      );
      setFiltered(matches);
      setIsOpen(matches.length > 0);
    } else {
      setIsOpen(false);
    }
  };

  const handleSelect = (symbol: string) => {
    if (disabled) return;
    onChange(symbol);
    setIsOpen(false);
  };

  return (
    <div className="relative w-full z-50" ref={wrapperRef}>
      <TerminalInput
        label="INSTRUMENT"
        value={value}
        onChange={handleInput}
        onFocus={() => !disabled && value && setIsOpen(true)}
        onBlur={onBlur}
        placeholder="e.g. NQ"
        className="uppercase" // Force visual uppercase
        disabled={disabled}
      />
      
      {isOpen && !disabled && (
        <ul className="absolute left-0 right-0 mt-1 bg-[var(--bg-surface)] border border-[var(--border-subtle)] max-h-48 overflow-y-auto scrollbar-thin">
          {filtered.map((contract) => (
            <li
              key={contract.symbol}
              className="px-3 py-2 text-sm font-mono-terminal hover:bg-[var(--bg-surface-hover)] cursor-pointer text-[var(--text-secondary)] hover:text-[var(--nav-blue)] border-b border-[var(--border-subtle)] last:border-0 flex justify-between items-center group"
              onClick={() => handleSelect(contract.symbol)}
            >
              <span className="font-bold text-[var(--text-primary)] group-hover:text-[var(--nav-blue)]">
                {contract.symbol}
              </span> 
              <span className="text-[10px] opacity-50 uppercase tracking-tighter">
                {contract.name}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
