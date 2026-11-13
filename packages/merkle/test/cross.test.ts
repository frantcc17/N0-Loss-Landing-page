import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { RUST_FIXTURE_PATH, rustFixture } from './rust-fixture.js';

const path = fileURLToPath(new URL(RUST_FIXTURE_PATH, import.meta.url));

describe('TypeScript-Rust cross test', () => {
  it('the Rust fixture verified by league_pool matches the tree built here', async () => {
    const expected = rustFixture();
    if (process.env['UPDATE_RUST_FIXTURE'] === '1') await writeFile(path, expected);
    const actual = (await readFile(path, 'utf8')).replace(/\r\n/g, '\n');
    expect(actual).toBe(expected);
  });
});
