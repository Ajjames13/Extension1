import React from 'react';
import { TerminalInput } from '../ui/TerminalInput';

interface StopLossInputProps {
  price: number | '';
  reason: string;
  onPriceChange: (val: number | '') => void;
  onReasonChange: (val: string) => void;
  disabled?: boolean;
  onBlur?: () => void;
}

export const StopLossInput: React.FC<StopLossInputProps> = ({ 
  price, 
  reason, 
  onPriceChange, 
  onReasonChange,
  disabled,
  onBlur
}) => {
  return (
    <div className="flex gap-4 w-full">
      <div className="w-1/3">
        <TerminalInput
          label="Stop Price"
          type="number"
          value={price}
          onChange={(e) => onPriceChange(e.target.valueAsNumber || '')}
          onBlur={onBlur}
          placeholder="0.00"
          className="font-mono-terminal"
          disabled={disabled}
        />
      </div>
      <div className="w-2/3">
        <TerminalInput
          label="Stop Reason"
          value={reason}
          onChange={(e) => onReasonChange(e.target.value)}
          onBlur={onBlur}
          placeholder="e.g. Under key swing low"
          disabled={disabled}
        />
      </div>
    </div>
  );
};
