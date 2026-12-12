/**
 * Einbettungsanbieter: Erkennung aus der Adresse, datenschutzfreundliche Einbett-Adressen, Rückfall.
 */
import { describe, expect, test } from 'vitest';
import { ANBIETER, alleSuchwoerter, anbieterErkennen, einbettungFuer, kartenRahmen, sekundenAus } from '../src/integration/einbettung/anbieter';

const FAELLE: [string, string, string][] = [
  ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90', 'video', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=90'],
  ['https://youtu.be/dQw4w9WgXcQ?t=1m30s', 'video', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=90'],
  ['https://www.youtube.com/shorts/abcdefghijk', 'video', 'https://www.youtube-nocookie.com/embed/abcdefghijk'],
  ['https://vimeo.com/channels/staff/123456', 'video', 'https://player.vimeo.com/video/123456?dnt=1'],
  ['https://www.dailymotion.com/video/x8abc12', 'video', 'https://www.dailymotion.com/embed/video/x8abc12'],
  ['https://www.loom.com/share/abc123', 'video', 'https://www.loom.com/embed/abc123'],
  ['https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC', 'audio', 'https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC'],
  ['https://www.figma.com/design/abcdefghijklmnopqrstuv/Name', 'design', 'https://www.figma.com/embed?embed_host=share&url=https%3A%2F%2Fwww.figma.com%2Fdesign%2Fabcdefghijklmnopqrstuv%2FName'],
  ['https://miro.com/app/board/uXjVabc=/', 'whiteboard', 'https://miro.com/app/live-embed/uXjVabc=/?embedMode=view_only_without_ui'],
  ['https://docs.google.com/spreadsheets/d/1AbC_d-e/edit#gid=0', 'tabelle', 'https://docs.google.com/spreadsheets/d/1AbC_d-e/preview'],
  ['https://docs.google.com/document/d/1AbC/edit', 'dokument', 'https://docs.google.com/document/d/1AbC/preview'],
  ['https://docs.google.com/presentation/d/1AbC/edit', 'praesentation', 'https://docs.google.com/presentation/d/1AbC/embed'],
  ['https://docs.google.com/forms/d/e/1FAIp/viewform', 'formular', 'https://docs.google.com/forms/d/e/1FAIp/viewform?embedded=true'],
  ['https://drive.google.com/file/d/1XyZ/view?usp=sharing', 'dokument', 'https://drive.google.com/file/d/1XyZ/preview'],
  ['https://tally.so/r/w4Abc', 'formular', 'https://tally.so/embed/w4Abc'],
  ['https://codepen.io/nutzer/pen/AbCdEf', 'code', 'https://codepen.io/nutzer/embed/AbCdEf?default-tab=result'],
  ['https://codesandbox.io/s/abc123', 'code', 'https://codesandbox.io/embed/abc123'],
  ['https://stackblitz.com/edit/vite-abc', 'code', 'https://stackblitz.com/edit/vite-abc?embed=1'],
];

describe('Anbieter erkennen', () => {
  test.each(FAELLE)('%s', (adresse, art, einbett) => {
    const erkannt = anbieterErkennen(adresse);
    expect(erkannt?.anbieter.art).toBe(art);
    expect(erkannt?.einbettAdresse).toBe(einbett);
  });

  test('Karten nur über openstreetmap.org', () => {
    const erkannt = anbieterErkennen('https://www.openstreetmap.org/?mlat=52.52&mlon=13.4#map=15/52.52/13.40');
    expect(erkannt?.anbieter.art).toBe('karte');
    const adresse = new URL(erkannt!.einbettAdresse);
    expect(adresse.origin + adresse.pathname).toBe('https://www.openstreetmap.org/export/embed.html');
    expect(adresse.searchParams.get('marker')).toBe('52.52,13.4');
    expect(adresse.searchParams.get('bbox')?.split(',')).toHaveLength(4);
    expect(anbieterErkennen('https://www.google.com/maps/place/Berlin')).toBeNull();
  });

  test('Rahmen der Karte umschließt den Mittelpunkt', () => {
    const [w, s, o, n] = kartenRahmen(15, 52.52, 13.4);
    expect(w).toBeLessThan(13.4);
    expect(o).toBeGreaterThan(13.4);
    expect(s).toBeLessThan(52.52);
    expect(n).toBeGreaterThan(52.52);
  });

  test('Rückfall: jede https-Seite als iframe, http und Unsinn nicht', () => {
    expect(anbieterErkennen('https://example.org/seite')).toBeNull();
    expect(einbettungFuer('https://example.org/seite')?.anbieter.id).toBe('seite');
    expect(einbettungFuer('http://example.org')).toBeNull();
    expect(einbettungFuer('javascript:alert(1)')).toBeNull();
    expect(einbettungFuer('kein link')).toBeNull();
  });

  test('jedes iframe hat sandbox und keine fremden Rechte für Formulare außer Formularen', () => {
    for (const anbieter of ANBIETER) {
      expect(anbieter.sandbox).toContain('allow-scripts');
      expect(anbieter.sandbox).not.toContain('allow-top-navigation');
      expect(anbieter.sandbox.includes('allow-forms')).toBe(anbieter.art === 'formular');
    }
  });

  test('Anbieternamen nur als Suchwörter', () => {
    const woerter = alleSuchwoerter();
    expect(woerter).toContain('youtube');
    expect(woerter).toContain('openstreetmap');
    expect(new Set(woerter).size).toBe(woerter.length);
  });

  test('Zeitangaben', () => {
    expect(sekundenAus('75')).toBe(75);
    expect(sekundenAus('1h2m3s')).toBe(3723);
    expect(sekundenAus('x')).toBeNull();
  });
});
