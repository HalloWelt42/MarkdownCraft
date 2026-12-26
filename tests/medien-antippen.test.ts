/** Der Finger holt dem Text keinen Fokus; Leiste und Griffe hängen dann am Merkmal des letzten Tipps. */
import { afterEach, describe, expect, it } from 'vitest';
import { ANGETIPPT, tippenMerken } from '../src/editor/erweiterungen/medien/auswahl';

function aufbau() {
  document.body.innerHTML = '<div id="text"><img alt=""></div><button>Woanders</button>';
  const flaeche = document.querySelector<HTMLElement>('#text')!;
  return { flaeche, bild: document.querySelector('img')!, knopf: document.querySelector('button')!, ab: tippenMerken(flaeche) };
}
function tippen(ziel: Element, art: string): void {
  ziel.dispatchEvent(Object.assign(new Event('pointerdown', { bubbles: true }), { pointerType: art }));
}

afterEach(() => document.body.replaceChildren());

describe('Antippen eines Mediums', () => {
  it('Finger und Stift setzen das Merkmal, die Maus nicht', () => {
    const { flaeche, bild, ab } = aufbau();
    for (const [art, da] of [['touch', true], ['mouse', false], ['pen', true]] as const) {
      tippen(bild, art);
      expect(flaeche.hasAttribute(ANGETIPPT)).toBe(da);
    }
    ab();
  });

  it('woanders tippen oder dort den Fokus haben nimmt es weg', () => {
    const { flaeche, bild, knopf, ab } = aufbau();
    tippen(bild, 'touch');
    tippen(knopf, 'touch');
    expect(flaeche.hasAttribute(ANGETIPPT)).toBe(false);
    tippen(bild, 'touch');
    knopf.focus();
    expect(flaeche.hasAttribute(ANGETIPPT)).toBe(false);
    ab();
  });

  it('nach dem Abmelden geschieht nichts mehr', () => {
    const { flaeche, bild, ab } = aufbau();
    ab();
    tippen(bild, 'touch');
    expect(flaeche.hasAttribute(ANGETIPPT)).toBe(false);
  });
});
