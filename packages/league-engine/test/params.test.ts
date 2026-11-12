import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const paramsText = readFileSync(`${root}config/params.v1.json`, 'utf8');
const specText = readFileSync(`${root}SPEC.md`, 'utf8');

describe('config/params.v1.json', () => {
  it('is valid JSON with version v1', () => {
    const params: unknown = JSON.parse(paramsText);
    expect(params).toMatchObject({ version: 'v1' });
  });

  it('matches the parameters block in SPEC.md exactly', () => {
    const block = /## Parámetros versionados[\s\S]*?```json\r?\n([\s\S]*?)```/.exec(specText);
    expect(block).not.toBeNull();
    const normalize = (text: string) => text.replace(/\r\n/g, '\n');
    expect(normalize(paramsText)).toBe(normalize(block?.[1] ?? ''));
  });
});
