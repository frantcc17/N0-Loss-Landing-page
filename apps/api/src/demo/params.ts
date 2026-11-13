// Versioned league parameters (config/params.<version>.json), embedded at build time so
// the bundled API needs no file access. Every league number comes from there (CLAUDE.md);
// cohorts keep the version they started with.

import { parseParams } from '@n0loss/league-engine';
import type { Params } from '@n0loss/league-engine';
import paramsV1 from '../../../../config/params.v1.json' with { type: 'json' };

export const CURRENT_PARAMS_VERSION = 'v1';
const VERSIONS: Readonly<Record<string, unknown>> = { v1: paramsV1 };
const cache = new Map<string, Params>();

export function loadParams(version: string = CURRENT_PARAMS_VERSION): Params {
  let params = cache.get(version);
  if (!params) {
    const raw = VERSIONS[version];
    if (raw === undefined) throw new RangeError(`Unknown params version ${version}`);
    params = parseParams(structuredClone(raw));
    cache.set(version, params);
  }
  return structuredClone(params);
}
