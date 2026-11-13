// Loads versioned league parameters from config/params.<version>.json.
// Every league number comes from there (CLAUDE.md); cohorts keep the version they started with.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseParams } from '@n0loss/league-engine';
import type { Params } from '@n0loss/league-engine';

export const CURRENT_PARAMS_VERSION = 'v1';
const CONFIG_DIR = join(import.meta.dirname, '..', '..', '..', '..', 'config');
const cache = new Map<string, Params>();

export function loadParams(version: string = CURRENT_PARAMS_VERSION): Params {
  if (!/^v\d+$/.test(version)) throw new RangeError(`Invalid params version ${version}`);
  let params = cache.get(version);
  if (!params) {
    params = parseParams(JSON.parse(readFileSync(join(CONFIG_DIR, `params.${version}.json`), 'utf8')));
    cache.set(version, params);
  }
  return structuredClone(params);
}
