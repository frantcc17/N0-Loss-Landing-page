// /reto replaces /demo: the landing links to the new demo, /demo redirects there for good,
// and the account page only sends the visitor to paths of this site after logging in.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Built from the path: in jsdom, URL is the DOM's class and fileURLToPath rejects it.
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function htmlFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'reto' ? [] : htmlFiles(path);
    return name.endsWith('.html') ? [path] : [];
  });
}

describe('/reto replaces /demo', () => {
  it('no page of the landing links to the old demo', () => {
    const offenders = [...htmlFiles(join(root, 'frontend')), ...htmlFiles(join(root, 'content'))]
      .filter(f => /next=\/demo\b|href="\/demo"/.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('redirects /demo to /reto permanently, and the old demo files are gone', () => {
    const vercel = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')) as { redirects?: { source: string; destination: string; permanent: boolean }[] };
    expect(vercel.redirects).toEqual(expect.arrayContaining([{ source: '/demo', destination: '/reto', permanent: true }]));
    expect(() => statSync(join(root, 'frontend', 'demo.html'))).toThrow();
    expect(() => statSync(join(root, 'frontend', 'demo.js'))).toThrow();
  });

  it('after logging in, goes back to a path of this site and never to another domain', () => {
    const safeNextPath = new Function(`${readFileSync(join(root, 'frontend', 'script.js'), 'utf8')}\nreturn safeNextPath;`)() as (next: unknown) => string;
    expect(safeNextPath('/reto')).toBe('/reto');
    expect(safeNextPath('/reto/verificar?cohorte=1&dia=2')).toBe('/reto/verificar?cohorte=1&dia=2');
    for (const bad of [null, '', 'reto', '//evil.example', '/\\evil.example', 'https://evil.example', 'javascript:alert(1)', '/reto"onmouseover=x']) {
      expect(safeNextPath(bad)).toBe('/reto');
    }
  });
});
