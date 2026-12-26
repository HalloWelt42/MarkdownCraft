/** Sprache wechseln, während ein Dialog offen ist: In den Einstellungen geht es, über Ungesichertem nicht. */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { Ruhe, ruheHalten } from '../src/kern/ruhe';
import { RUHE_EINSTELLUNGEN, spracheWaehlen } from '../src/oberflaeche/dienste/sprache';
import { sprache } from '../src/sprachen/sprachen';

describe('Sprache wählen', () => {
  let frei: (() => void)[] = [];
  const andere = sprache() === 'de' ? 'en' : 'de';
  beforeEach(() => zuruecksetzen());
  afterEach(() => {
    for (const f of frei) f();
    frei = [];
  });

  it('in den offenen Einstellungen lädt die Oberfläche in der gewählten Sprache neu', async () => {
    frei.push(ruheHalten(RUHE_EINSTELLUNGEN));
    const neuLaden = vi.fn();
    spracheWaehlen(andere, neuLaden);
    await vi.waitFor(() => expect(neuLaden).toHaveBeenCalledOnce());
    expect(einstellungen.sprache).toBe(andere);
  });

  it('ein anderer offener Dialog hält den Wechsel auf, auch über den Einstellungen', async () => {
    frei.push(ruheHalten(RUHE_EINSTELLUNGEN), ruheHalten('dialog'));
    const vorher = einstellungen.sprache;
    const neuLaden = vi.fn();
    spracheWaehlen(andere, neuLaden);
    await Promise.resolve();
    expect(neuLaden).not.toHaveBeenCalled();
    expect(einstellungen.sprache).toBe(vorher);
  });

  it('von selbst lädt über offenen Einstellungen weiter nichts neu', () => {
    const r = new Ruhe(() => 1e9);
    r.halten(RUHE_EINSTELLUNGEN);
    expect(r.ruhig()).toBe(false);
    expect(r.ruhig({ eingabeEgal: true })).toBe(false);
    expect(readFileSync('src/oberflaeche/dialoge/Einstellungen.svelte', 'utf-8')).toContain('ruheGrund={RUHE_EINSTELLUNGEN}');
  });
});
