// Stars are the only thing redeemed; emblems are recognition. Both are explained with their artwork.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BADGES, STAR_IMAGES } from '../src/texts.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'frontend');
const page = (path: string): string => readFileSync(join(root, path), 'utf8');

describe('stars and emblems', () => {
  it('every image of the app and of the landing exists', () => {
    const used = [
      ...Object.values(STAR_IMAGES),
      ...Object.values(BADGES).flatMap(b => [`/emblemas/${b.image}.svg`, `/emblemas/${b.locked}.svg`]),
      ...['index.html', 'ligas.html'].flatMap(p => [...page(p).matchAll(/src="(\/(?:estrellas|emblemas)\/[^"]+)"/g)].map(m => m[1] ?? '')),
    ];
    for (const src of used) expect(existsSync(join(root, src)), src).toBe(true);
  });

  it('ligas explains each star and each emblem with its image', () => {
    const html = page('ligas.html');
    for (const src of Object.values(STAR_IMAGES)) expect(html).toContain(`src="${src}"`);
    for (const b of Object.values(BADGES)) expect(html).toContain(`src="/emblemas/${b.image}.svg"`);
    expect(html).toContain('Las estrellas son lo único que se canjea');
  });

  it('no page talks about redeeming emblems or keeps the old name', () => {
    for (const name of ['index.html', 'ligas.html', 'faq.html', 'patrocinadores.html', 'mi-plaza.html', 'bases.html', 'whitepaper.html']) {
      expect(page(name), name).not.toMatch(/insignia|emblemas canjeables|coste en emblemas/i);
    }
  });
});

describe('AdSense', () => {
  it('shows no ads on any page: requests are paused before the code loads, and nothing resumes them or adds a unit', () => {
    const names = [
      ...readdirSync(root).filter(n => n.endsWith('.html')),
      ...readdirSync(join(root, 'guias')).map(n => `guias/${n}`),
    ];
    for (const name of names) {
      const html = page(name);
      if (html.includes('adsbygoogle.js')) {
        const pause = html.indexOf('.pauseAdRequests = 1;</script>');
        expect(pause, name).toBeGreaterThan(0);
        expect(pause, name).toBeLessThan(html.indexOf('adsbygoogle.js'));
      }
      expect(html, name).not.toMatch(/pauseAdRequests\s*=\s*0|<ins[^>]*adsbygoogle|adsbygoogle[^;<]*\.push/);
    }
    expect(page('script.js')).not.toContain('adsbygoogle');
  });

  it('loads on the informative pages, never on the account page, and ads.txt declares the same publisher', () => {
    const client = /adsbygoogle\.js\?client=ca-(pub-\d+)"/;
    const publisher = client.exec(page('index.html'))?.[1];
    expect(publisher).toBeDefined();
    for (const name of ['faq.html', 'ligas.html', 'guias/index.html']) expect(client.exec(page(name))?.[1], name).toBe(publisher);
    for (const name of ['cuenta.html', 'privacidad.html', 'terminos.html']) expect(page(name), name).not.toContain('adsbygoogle');
    expect(page('ads.txt')).toBe(`google.com, ${publisher}, DIRECT, f08c47fec0942fa0\n`);
    expect(page('index.html')).not.toContain('No usamos ni planeamos usar cookies publicitarias');
  });
});
