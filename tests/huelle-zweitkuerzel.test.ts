import { describe, expect, it } from 'vitest';
import { plattform } from '../src/kern/befehle';
import { anzeigeTeile, passendesZweitKuerzel, zweitKuerzelVon } from '../src/oberflaeche/logik/zweitKuerzel';

function taste(key: string, mehr: Partial<KeyboardEventInit> = {}, ziel?: HTMLElement): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, ...mehr });
  if (ziel) Object.defineProperty(e, 'target', { value: ziel });
  return e;
}

const mod: Partial<KeyboardEventInit> = plattform === 'mac' ? { metaKey: true } : { ctrlKey: true };

describe('Zweitkürzel', () => {
  it('nimmt "+" der deutschen Tastatur für größere Schrift', () => {
    expect(passendesZweitKuerzel(taste('+', mod))?.befehl).toBe('ansicht.schriftGroesser');
    expect(passendesZweitKuerzel(taste('+', { ...mod, shiftKey: true }))?.befehl).toBe('ansicht.schriftGroesser');
    expect(passendesZweitKuerzel(taste('+'))).toBeUndefined();
  });

  it('öffnet die Kürzelübersicht mit ? nur außerhalb von Eingabefeldern', () => {
    expect(passendesZweitKuerzel(taste('?', { shiftKey: true }))?.befehl).toBe('hilfe.kuerzel');
    const feld = document.createElement('input');
    expect(passendesZweitKuerzel(taste('?', { shiftKey: true }, feld))).toBeUndefined();
  });

  it('geht mit Alt und Pfeilen zurück und vor, nicht im Text', () => {
    expect(passendesZweitKuerzel(taste('ArrowLeft', { altKey: true }))?.befehl).toBe('navigation.zurueck');
    expect(passendesZweitKuerzel(taste('ArrowRight', { altKey: true }))?.befehl).toBe('navigation.vor');
    const textfeld = document.createElement('textarea');
    expect(passendesZweitKuerzel(taste('ArrowLeft', { altKey: true }, textfeld))).toBeUndefined();
  });

  it('liefert Anzeigen je Befehl ohne Doppel', () => {
    expect(zweitKuerzelVon('ansicht.schriftGroesser')).toEqual(['Mod++']);
    expect(zweitKuerzelVon('navigation.zurueck')).toEqual(['Alt+ArrowLeft', 'Mod+[']);
  });

  it('zerlegt Kürzel mit der Taste "+"', () => {
    expect(anzeigeTeile('Mod++').at(-1)).toBe('+');
    expect(anzeigeTeile('Mod++')).toHaveLength(2);
  });
});
