import {
  compressToEncodedURIComponent,
  decompressFromEncodedURIComponent,
} from 'lz-string';
import type { SimulationDocument } from '../state/types';
import { validateScenarioObject, type ScenarioParseResult } from './schema';

export const URL_HASH_PREFIX = '#s=';
export const MAX_SAFE_SHARE_URL_CHARS = 4000;

export interface EncodedShareUrl {
  readonly hash: string;
  readonly fullUrl: string;
  readonly charLength: number;
  readonly exceedsLimit: boolean;
}

/**
 * Encodes a SimulationDocument into a compact, URI-safe compressed hash (`#s=...`)
 * and checks against the 4,000-character safe URL ceiling (FR-16, R-06).
 */
export function encodeScenarioToUrl(
  doc: SimulationDocument,
  baseUrl = typeof window !== 'undefined'
    ? `${window.location.origin}${window.location.pathname}`
    : 'https://trajectory.studio/'
): EncodedShareUrl {
  const json = JSON.stringify(doc);
  const compressed = compressToEncodedURIComponent(json);
  const hash = `${URL_HASH_PREFIX}${compressed}`;
  const fullUrl = `${baseUrl}${hash}`;
  return {
    hash,
    fullUrl,
    charLength: fullUrl.length,
    exceedsLimit: fullUrl.length > MAX_SAFE_SHARE_URL_CHARS,
  };
}

/**
 * Decodes and strictly validates a `#s=...` URL hash payload.
 * Returns null if the hash does not contain a TrajectoryStudio scenario prefix.
 */
export function decodeScenarioFromUrlHash(hashStr: string): ScenarioParseResult | null {
  if (!hashStr || !hashStr.startsWith(URL_HASH_PREFIX)) {
    return null;
  }

  const encoded = hashStr.slice(URL_HASH_PREFIX.length);
  if (!encoded || encoded.length > 16_000) {
    return {
      ok: false,
      error: {
        id: `url-${Date.now()}`,
        errorClass: 'user_input',
        code: 'INVALID_SHARE_URL',
        message: 'Shared scenario URL is empty or exceeds maximum length.',
        timestampMs: Date.now(),
      },
    };
  }

  let jsonStr: string | null = null;
  try {
    jsonStr = decompressFromEncodedURIComponent(encoded);
  } catch {
    jsonStr = null;
  }

  if (!jsonStr) {
    return {
      ok: false,
      error: {
        id: `url-${Date.now()}`,
        errorClass: 'user_input',
        code: 'CORRUPT_SHARE_URL',
        message: 'Could not decompress shared scenario URL — the link may be truncated or corrupted.',
        timestampMs: Date.now(),
      },
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    return {
      ok: false,
      error: {
        id: `url-${Date.now()}`,
        errorClass: 'user_input',
        code: 'CORRUPT_SHARE_URL',
        message: 'Shared scenario URL contained invalid JSON data.',
        timestampMs: Date.now(),
      },
    };
  }

  return validateScenarioObject(parsed);
}
