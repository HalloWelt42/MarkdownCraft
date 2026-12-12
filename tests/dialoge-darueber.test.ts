/**
 * Rückfragen und Hilfe legen sich über den offenen Dialog, statt ihn zu ersetzen. So bleibt etwa die Karte
 * "Zugang für andere Programme" in den Einstellungen mit dem Wert eines neuen Schlüssels stehen.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { HILFE_START } from '../src/inhalte/hilfe/index';
import { hilfe, hilfeOeffnen, hilfeSchliessen, hilfeUeberDialog } from '../src/oberflaeche/hilfe/zustand.svelte';
import {
  bestaetigen, bestaetigenDarueber, dialogBeantworten, dialoge, dialogOeffnen, dialogSchliessen, type BestaetigungsAnfrage,
} from '../src/oberflaeche/zustand/dialoge.svelte';

const FRAGE: BestaetigungsAnfrage = { titel: 'Schlüssel "Skript" widerrufen?', text: 'Gilt ab sofort nicht mehr.', knopf: 'Widerrufen' };

afterEach(() => {
  dialogSchliessen();
  hilfeSchliessen();
});

describe('Rückfrage über dem offenen Dialog', () => {
  it('lässt die Einstellungen darunter stehen und antwortet', async () => {
    dialogOeffnen({ art: 'einstellungen', tab: 'anbindungen' });
    const einstellungen = dialoge.offen;
    const antwort = bestaetigenDarueber(FRAGE);
    expect(dialoge.offen).toBe(einstellungen);
    expect(dialoge.darueber?.anfrage).toEqual(FRAGE);
    dialoge.darueber?.antwort(true);
    expect(await antwort).toBe(true);
    expect(dialoge.darueber).toBeNull();
    expect(dialoge.offen).toBe(einstellungen);
  });

  it('bekommt ein Nein, wenn der Dialog darunter geht, ersetzt wird oder eine neue Rückfrage kommt', async () => {
    dialogOeffnen({ art: 'einstellungen', tab: 'anbindungen' });
    const geschlossen = bestaetigenDarueber(FRAGE);
    dialogSchliessen();
    expect(await geschlossen).toBe(false);
    expect(dialoge.darueber).toBeNull();

    dialogOeffnen({ art: 'einstellungen', tab: 'anbindungen' });
    const ersetzt = bestaetigenDarueber(FRAGE);
    dialogOeffnen({ art: 'pdf', dateityp: 'pdf' });
    expect(await ersetzt).toBe(false);

    const erste = bestaetigenDarueber(FRAGE);
    const zweite = bestaetigenDarueber({ ...FRAGE, titel: 'Zweite' });
    expect(await erste).toBe(false);
    expect(dialoge.darueber?.anfrage.titel).toBe('Zweite');
    dialogBeantworten();
    expect(await zweite).toBe(false);
  });

  it('ohne offenen Dialog wie eine gewöhnliche Bestätigung', async () => {
    const antwort = bestaetigenDarueber(FRAGE);
    expect(dialoge.offen?.art).toBe('bestaetigen');
    expect(dialoge.darueber).toBeNull();
    if (dialoge.offen?.art === 'bestaetigen') dialoge.offen.antwort(true);
    expect(await antwort).toBe(true);
  });

  it('eine gewöhnliche Bestätigung ersetzt den Dialog weiterhin', async () => {
    dialogOeffnen({ art: 'einstellungen', tab: 'editor' });
    const antwort = bestaetigen(FRAGE);
    expect(dialoge.offen?.art).toBe('bestaetigen');
    dialogSchliessen();
    expect(await antwort).toBe(false);
  });
});

describe('Hilfe über dem offenen Dialog', () => {
  it('legt sich über die Einstellungen, ohne sie zu schließen', () => {
    dialogOeffnen({ art: 'einstellungen', tab: 'anbindungen' });
    const einstellungen = dialoge.offen;
    hilfeOeffnen(HILFE_START);
    expect(dialoge.offen).toBe(einstellungen);
    expect(hilfeUeberDialog()).toBe(true);
    // Wege in der Hilfe ändern daran nichts.
    hilfeOeffnen(HILFE_START, 'irgendwo');
    expect(hilfeUeberDialog()).toBe(true);
    hilfeSchliessen();
    expect(hilfeUeberDialog()).toBe(false);
    expect(dialoge.offen).toBe(einstellungen);
  });

  it('ein danach geöffneter Dialog liegt über der Hilfe', () => {
    dialogOeffnen({ art: 'einstellungen', tab: 'anbindungen' });
    hilfeOeffnen(HILFE_START);
    dialogOeffnen({ art: 'einstellungen', tab: 'darstellung' });
    expect(hilfe.offen).not.toBeNull();
    expect(hilfeUeberDialog()).toBe(false);
  });

  it('ohne Dialog liegt sie über nichts', () => {
    hilfeOeffnen(HILFE_START);
    expect(hilfeUeberDialog()).toBe(false);
    dialogOeffnen({ art: 'pdf', dateityp: 'pdf' });
    expect(hilfeUeberDialog()).toBe(false);
  });
});
