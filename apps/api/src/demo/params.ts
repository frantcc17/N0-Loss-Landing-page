// Versioned league parameters (config/params.<version>.json), embedded at build time so
// the bundled API needs no file access. Every league number comes from there (CLAUDE.md);
// cohorts keep the version they started with.

import { parseParams } from '@n0loss/league-engine';
import type { Params } from '@n0loss/league-engine';
import paramsV1 from '../../../../config/params.v1.json' with { type: 'json' };
import paramsV2 from '../../../../config/params.v2.json' with { type: 'json' };
import paramsV3 from '../../../../config/params.v3.json' with { type: 'json' };
import paramsV4 from '../../../../config/params.v4.json' with { type: 'json' };

/**
 * New cohorts start with v4 (the v3 quarterly prize with habit stars, badges, real participants first
 * on ties and videos that add nothing to the pool); earlier cohorts finish with their version.
 */
export const CURRENT_PARAMS_VERSION = 'v4';
const VERSIONS: Readonly<Record<string, unknown>> = { v1: paramsV1, v2: paramsV2, v3: paramsV3, v4: paramsV4 };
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
