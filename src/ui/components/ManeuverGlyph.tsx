import React from 'react';
import type { BurnAxisKey } from '../../state/types';

/**
 * Colorblind-safe aerospace / KSP maneuver glyphs so color is never the sole cue (NFR-6).
 */
export const ManeuverGlyph: React.FC<{ axis: BurnAxisKey; className?: string }> = ({
  axis,
  className = 'h-4 w-4',
}) => {
  switch (axis) {
    case 'prograde':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="5.5" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
          <path d="M12 2.5v4M2.5 12h4M17.5 12h4" strokeLinecap="round" />
        </svg>
      );
    case 'retrograde':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="5.5" />
          <path d="M8.5 8.5l7 7M15.5 8.5l-7 7M12 2.5v4M2.5 12h4M17.5 12h4" strokeLinecap="round" />
        </svg>
      );
    case 'normal':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={className} aria-hidden="true">
          <polygon points="12,4 20,18.5 4,18.5" strokeLinejoin="round" />
          <circle cx="12" cy="14" r="1.5" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'antinormal':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={className} aria-hidden="true">
          <polygon points="12,20 20,5.5 4,5.5" strokeLinejoin="round" />
          <path d="M9.5 10h5" strokeLinecap="round" />
        </svg>
      );
    case 'radial_out':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="5" />
          <path d="M12 2.5v4.5M12 17v4.5M2.5 12H7M17 12h4.5" strokeLinecap="round" />
        </svg>
      );
    case 'radial_in':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="6" />
          <path d="M12 6v4M12 14v4M6 12h4M14 12h4" strokeLinecap="round" />
        </svg>
      );
  }
};
