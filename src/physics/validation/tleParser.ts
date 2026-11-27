import { J2000_UNIX_MS } from '../constants/bodies';
import type { ErrorClass } from './sanitize';

export interface ParsedTleRecord {
  readonly name: string;
  readonly line1: string;
  readonly line2: string;
  readonly catalogNumber: string;
  readonly epochSec: number; // SI seconds from J2000.0
  readonly epochUtcIso: string;
  readonly inclinationDeg: number;
  readonly eccentricity: number;
  readonly meanMotionRevPerDay: number;
}

export type TleParseResult =
  | { readonly ok: true; readonly record: ParsedTleRecord }
  | {
      readonly ok: false;
      readonly error: { readonly errorClass: ErrorClass; readonly code: string; readonly message: string };
    };

export const STALE_TLE_THRESHOLD_SEC = 14 * 86_400; // 14 days (Phase 1.5 §2.3)

/**
 * Computes standard NORAD TLE modulo-10 checksum over characters 0..67.
 * Digits add their face value; '-' adds 1; all other characters add 0.
 */
export function computeTleChecksum(line: string): number {
  let sum = 0;
  for (let i = 0; i < 68; i++) {
    const ch = line[i]!;
    if (ch >= '0' && ch <= '9') {
      sum += ch.charCodeAt(0) - 48;
    } else if (ch === '-') {
      sum += 1;
    }
  }
  return sum % 10;
}

function tleEpochToJ2000Sec(epochYear2: number, epochDayOfYear: number): {
  epochSec: number;
  utcIso: string;
} {
  // NORAD convention: 57..99 -> 1957..1999; 00..56 -> 2000..2056
  const fullYear = epochYear2 >= 57 ? 1900 + epochYear2 : 2000 + epochYear2;
  const jan1Ms = Date.UTC(fullYear, 0, 1, 0, 0, 0);
  // Day 1.0 = Jan 1 00:00:00 UTC
  const epochMs = jan1Ms + (epochDayOfYear - 1) * 86_400_000;
  return {
    epochSec: (epochMs - J2000_UNIX_MS) / 1000,
    utcIso: new Date(epochMs).toISOString(),
  };
}

/**
 * Strictly parses and validates a 2-line or 3-line NORAD TLE text block.
 * Enforces line lengths, line numbers, matching catalog IDs, and modulo-10 checksums.
 */
export function parseTleText(rawText: string): TleParseResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    return {
      ok: false,
      error: {
        errorClass: 'user_input',
        code: 'TLE_INCOMPLETE',
        message: 'TLE must contain at least 2 lines (Line 1 starting with "1 " and Line 2 starting with "2 ").',
      },
    };
  }

  let name = 'Imported Satellite';
  let line1 = '';
  let line2 = '';

  const idx1 = lines.findIndex((l) => l.startsWith('1 '));
  if (idx1 === -1 || idx1 + 1 >= lines.length || !lines[idx1 + 1]!.startsWith('2 ')) {
    return {
      ok: false,
      error: {
        errorClass: 'user_input',
        code: 'TLE_FORMAT_INVALID',
        message: 'Could not locate consecutive Line 1 ("1 ...") and Line 2 ("2 ...") records.',
      },
    };
  }

  if (idx1 > 0) {
    name = lines[idx1 - 1]!.trim().slice(0, 80) || name;
  }
  line1 = lines[idx1]!;
  line2 = lines[idx1 + 1]!;

  if (line1.length < 69 || line2.length < 69) {
    return {
      ok: false,
      error: {
        errorClass: 'user_input',
        code: 'TLE_LINE_LENGTH',
        message: `TLE lines must be 69 characters long (got Line 1: ${line1.length}, Line 2: ${line2.length}).`,
      },
    };
  }

  const check1Expected = Number(line1[68]);
  const check1Actual = computeTleChecksum(line1);
  if (!Number.isInteger(check1Expected) || check1Expected !== check1Actual) {
    return {
      ok: false,
      error: {
        errorClass: 'user_input',
        code: 'TLE_CHECKSUM_LINE1',
        message: `Line 1 checksum mismatch (expected ${check1Actual}, found "${line1[68]}").`,
      },
    };
  }

  const check2Expected = Number(line2[68]);
  const check2Actual = computeTleChecksum(line2);
  if (!Number.isInteger(check2Expected) || check2Expected !== check2Actual) {
    return {
      ok: false,
      error: {
        errorClass: 'user_input',
        code: 'TLE_CHECKSUM_LINE2',
        message: `Line 2 checksum mismatch (expected ${check2Actual}, found "${line2[68]}").`,
      },
    };
  }

  const cat1 = line1.slice(2, 7).trim();
  const cat2 = line2.slice(2, 7).trim();
  if (cat1 !== cat2) {
    return {
      ok: false,
      error: {
        errorClass: 'user_input',
        code: 'TLE_CATALOG_MISMATCH',
        message: `Catalog numbers do not match between Line 1 (${cat1}) and Line 2 (${cat2}).`,
      },
    };
  }

  const epochYear2 = Number(line1.slice(18, 20));
  const epochDay = Number(line1.slice(20, 32));
  const incDeg = Number(line2.slice(8, 16));
  const eccStr = line2.slice(26, 33).trim();
  const ecc = Number(`0.${eccStr}`);
  const meanMotion = Number(line2.slice(52, 63));

  if (
    !Number.isFinite(epochYear2) ||
    !Number.isFinite(epochDay) ||
    !Number.isFinite(incDeg) ||
    !Number.isFinite(ecc) ||
    !Number.isFinite(meanMotion) ||
    meanMotion <= 0
  ) {
    return {
      ok: false,
      error: {
        errorClass: 'user_input',
        code: 'TLE_NUMERIC_PARSE',
        message: 'TLE contains non-numeric orbital parameters.',
      },
    };
  }

  const { epochSec, utcIso } = tleEpochToJ2000Sec(epochYear2, epochDay);

  return {
    ok: true,
    record: {
      name,
      line1: line1.slice(0, 69),
      line2: line2.slice(0, 69),
      catalogNumber: cat1,
      epochSec,
      epochUtcIso: utcIso,
      inclinationDeg: incDeg,
      eccentricity: ecc,
      meanMotionRevPerDay: meanMotion,
    },
  };
}

export function isTleStale(tleEpochSec: number, simTimeSec: number): boolean {
  return Math.abs(simTimeSec - tleEpochSec) > STALE_TLE_THRESHOLD_SEC;
}

export function j2000SecToUtcIso(epochSec: number): string {
  return new Date(J2000_UNIX_MS + epochSec * 1000).toISOString();
}
