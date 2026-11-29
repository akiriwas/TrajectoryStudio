import React, { useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';

export interface NumericSliderProps {
  id: string;
  symbol: string;
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  decimals?: number;
  accentColor: string;
  locked?: boolean;
  dimmedNote?: string;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  onChange: (value: number) => void;
  onHoverChange?: (hovered: boolean) => void;
}

export const NumericSlider: React.FC<NumericSliderProps> = ({
  id,
  symbol,
  label,
  unit,
  value,
  min,
  max,
  step,
  decimals = 2,
  accentColor,
  locked = false,
  dimmedNote,
  onDragStart,
  onDragEnd,
  onChange,
  onHoverChange,
}) => {
  const [textValue, setTextValue] = useState(value.toFixed(decimals));
  const [isEditingText, setIsEditingText] = useState(false);
  const editingRef = useRef(false);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (!isEditingText) {
      setTextValue(value.toFixed(decimals));
    }
  }, [value, decimals, isEditingText]);

  const finishDrag = () => {
    if (draggingRef.current) {
      draggingRef.current = false;
      onDragEnd?.();
    }
  };

  useEffect(() => {
    const handleGlobalUp = () => finishDrag();
    window.addEventListener('pointerup', handleGlobalUp);
    window.addEventListener('pointercancel', handleGlobalUp);
    return () => {
      window.removeEventListener('pointerup', handleGlobalUp);
      window.removeEventListener('pointercancel', handleGlobalUp);
    };
  });

  const handleTextCommit = () => {
    if (!editingRef.current) return;
    editingRef.current = false;
    setIsEditingText(false);
    const parsed = Number(textValue);
    if (!Number.isFinite(parsed)) {
      setTextValue(value.toFixed(decimals));
      return;
    }
    const clamped = Math.max(min, Math.min(max, parsed));
    if (Math.abs(clamped - value) > 1e-9) {
      onChange(clamped);
    } else {
      setTextValue(value.toFixed(decimals));
    }
  };

  return (
    <div
      data-testid={`slider-${id}`}
      className="rounded-lg border px-3 py-2 transition-colors"
      style={{
        borderColor: 'var(--border-subtle)',
        background: 'var(--surface-elevated)',
      }}
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
      onFocus={() => onHoverChange?.(true)}
      onBlur={() => onHoverChange?.(false)}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label htmlFor={id} className="flex items-center gap-1.5 text-xs font-medium">
          <span
            className="inline-flex h-5 w-5 items-center justify-center rounded font-mono text-xs font-bold"
            style={{
              background: `color-mix(in srgb, ${accentColor} 18%, transparent)`,
              color: accentColor,
            }}
          >
            {symbol}
          </span>
          <span style={{ color: 'var(--text-primary)' }}>{label}</span>
          {locked && (
            <span title="Locked by scenario" aria-label="Locked">
              <Lock className="h-3 w-3" style={{ color: 'var(--text-muted)' }} />
            </span>
          )}
        </label>

        <div className="flex items-center gap-1">
          <input
            aria-label={`${label} numeric value (${unit})`}
            type="text"
            inputMode="decimal"
            disabled={locked}
            value={textValue}
            onFocus={() => {
              editingRef.current = true;
              setIsEditingText(true);
            }}
            onChange={(e) => setTextValue(e.target.value)}
            onBlur={handleTextCommit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                handleTextCommit();
                (e.target as HTMLInputElement).blur();
              } else if (e.key === 'Escape') {
                editingRef.current = false;
                setIsEditingText(false);
                setTextValue(value.toFixed(decimals));
                (e.target as HTMLInputElement).blur();
              }
            }}
            className="tabular-nums w-20 rounded border px-1.5 py-0.5 text-right font-mono text-xs focus:outline-none"
            style={{
              background: 'var(--bg-canvas)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          />
          {unit && (
            <span className="w-7 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {unit}
            </span>
          )}
        </div>
      </div>

      <input
        id={id}
        type="range"
        className="ts-slider"
        disabled={locked}
        min={min}
        max={max}
        step={step}
        value={Math.max(min, Math.min(max, value))}
        onPointerDown={() => {
          if (!locked && !draggingRef.current) {
            draggingRef.current = true;
            onDragStart?.();
          }
        }}
        onChange={(e) => {
          const nextVal = Number(e.target.value);
          if (Number.isFinite(nextVal)) {
            onChange(nextVal);
          }
        }}
      />

      {dimmedNote && (
        <p className="mt-1 text-[11px] leading-snug" style={{ color: 'var(--accent-warning)' }}>
          {dimmedNote}
        </p>
      )}
    </div>
  );
};
