import { describe, expect, it } from 'vitest';
import { symboleInHtml, symboleInManifest } from '../src/oberflaeche/vite-symbole';

const gelesen: string[] = [];
const lesen = (name: string) => {
  gelesen.push(name);
  return `B64(${name})`;
};

describe('Symbol für den Home-Bildschirm eingebettet', () => {
  it('ersetzt die Adresse jedes apple-touch-icon, auch mit Fassungskennung', () => {
    const html = [
      '<link rel="icon" href="/favicon.svg?v=1a" type="image/svg+xml" />',
      '<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=1a" sizes="180x180" />',
    ].join('\n');
    const neu = symboleInHtml(html, lesen);
    expect(neu).toContain('<link rel="apple-touch-icon" href="data:image/png;base64,B64(apple-touch-icon.png)" sizes="180x180" />');
    expect(neu).toContain('href="/favicon.svg?v=1a"');
  });

  it('bettet im Manifest nur Symbole mit purpose any ein, maskierbare bleiben Adressen', () => {
    const manifest = JSON.stringify({
      name: 'MarkdownCraft',
      icons: [
        { src: '/icon-192.png?v=1a', sizes: '192x192', purpose: 'any' },
        { src: '/icon-512.png', sizes: '512x512' },
        { src: '/icon-maskierbar-192.png?v=1a', sizes: '192x192', purpose: 'maskable' },
      ],
    });
    const neu = JSON.parse(symboleInManifest(manifest, lesen)) as { name: string; icons: { src: string }[] };
    expect(neu.name).toBe('MarkdownCraft');
    expect(neu.icons.map((s) => s.src)).toEqual([
      'data:image/png;base64,B64(icon-192.png)',
      'data:image/png;base64,B64(icon-512.png)',
      '/icon-maskierbar-192.png?v=1a',
    ]);
  });
});
