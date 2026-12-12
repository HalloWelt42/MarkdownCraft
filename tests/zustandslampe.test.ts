/**
 * Die Lampe einer Karte in den Einstellungen sagt ihren Zustand auch ohne Farbe, als Tooltip und als Bild mit
 * Namen, wie zuvor in der Karte einer Anbindung. Neben der Lampe steht derselbe Text.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Lampe braucht die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { flushSync, mount, unmount } from 'svelte';
import ZustandsLampe from '../src/oberflaeche/bausteine/ZustandsLampe.svelte';

afterEach(() => document.body.replaceChildren());

describe('Zustandslampe', () => {
  it('trägt ihren Zustand als Tooltip und als Bild mit Namen, daneben derselbe Text', () => {
    const lampe = mount(ZustandsLampe, { target: document.body, props: { farbe: 'gelb', text: 'Gesperrt' } });
    flushSync();
    const punkt = document.querySelector('.lampe');
    expect(punkt?.classList.contains('gelb')).toBe(true);
    expect(punkt?.getAttribute('role')).toBe('img');
    expect(punkt?.getAttribute('aria-label')).toBe('Gesperrt');
    expect(punkt?.getAttribute('title')).toBe('Gesperrt');
    expect(punkt?.getAttribute('aria-hidden')).toBeNull();
    expect(document.querySelector('.zustand')?.textContent?.trim()).toBe('Gesperrt');
    void unmount(lampe);
  });
});
