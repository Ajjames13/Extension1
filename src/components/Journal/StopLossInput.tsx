import React from 'react';
import { TerminalInput } from '../ui/TerminalInput';

interface StopLossInputProps {
  price: number | '';
  reason: string;
  onPriceChange: (val: number | '') => void;
  onReasonChange: (val: string) => void;
}

export const StopLossInput: React.FC<StopLossInputProps> = ({ 
  price, 
  reason, 
  onPriceChange, 
  onReasonChange 
}) => {
  return (
    <div className="flex gap-4 w-full">
      <div className="w-1/3">
        <TerminalInput
          label="Stop Price"
          type="number"
          value={price}
          onChange={(e) => onPriceChange(e.target.valueAsNumber || '')}
          placeholder="0.00"
        />
      </div>
      <div className="w-2/3">
        <TerminalInput
          label="Reason (Required)"
          value={reason}
          onChange={(e) => onReasonChange(e.target.value)}
          placeholder="e.g. Under key swing low"
        />
      </div>
    </div>
  );
};