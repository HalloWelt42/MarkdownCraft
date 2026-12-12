// Logik der Karte "Eigenschaften": welche Felder sie zeigt, wie Werte aussehen, wie aus Eingaben Werte
// werden und was sie zu Fehlern sagt.
import { describe, expect, it } from 'vitest';
import { eigenschaftSetzen, eigenschaftenLesen } from '../src/markdown/eigenschaften';
import {
  datumAnzeigen, datumHeute, einzeilig, eingabeFehlerText, kartenEigenschaften, linkAnzeigen, linkAusEingabe,
  listeAusEingabe, nameFehler, wertAusEingabe, yamlFehlerText,
} from '../src/oberflaeche/logik/eigenschaften';

const SEITE = '---\ntitle: Einkauf\nicon: 🛒\ntags: [haushalt]\nstatus: offen\nanzahl: 3\n---\n# Einkauf\n';

describe('Karte Eigenschaften: Logik', () => {
  it('zeigt alle Felder außer Titel, Symbol und Schlagwörtern, kennt aber jeden Schlüssel', () => {
    const lesung = kartenEigenschaften(SEITE);
    expect(lesung.gueltig).toBe(true);
    if (!lesung.gueltig) return;
    expect(lesung.liste.map((e) => e.schluessel)).toEqual(['status', 'anzahl']);
    expect(lesung.alle).toEqual(['title', 'icon', 'tags', 'status', 'anzahl']);
  });

  it('ein kaputter Vorspann nennt Grund und Zeile', () => {
    const lesung = kartenEigenschaften('---\nstatus: "offen\n  weiter\n---\nText\n');
    expect(lesung.gueltig).toBe(false);
    if (lesung.gueltig) return;
    expect(yamlFehlerText(lesung)).toBe('In Zeile 2 fehlt das schließende Anführungszeichen.');
    const doppelt = eigenschaftenLesen('---\na: 1\na: 2\n---\n');
    if (doppelt.gueltig) throw new Error('doppelt erwartet');
    expect(yamlFehlerText(doppelt)).toContain('"a"');
  });

  it('Datum und Link lesen sich ruhig', () => {
    expect(datumAnzeigen('2026-03-07')).toBe('07.03.2026');
    expect(datumHeute(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(linkAnzeigen('https://beispiel.de/')).toBe('beispiel.de');
    expect(linkAnzeigen('mailto:post@example.org')).toBe('post@example.org');
  });

  it('Eingaben werden zu Werten', () => {
    expect(wertAusEingabe({ art: 'zahl', text: '3,5', an: false })).toEqual({ art: 'zahl', text: '3.5' });
    expect(wertAusEingabe({ art: 'zahl', text: 'drei', an: false })).toEqual({ fehler: 'zahl' });
    expect(wertAusEingabe({ art: 'datum', text: '2026-02-30', an: false })).toEqual({ fehler: 'datum' });
    expect(wertAusEingabe({ art: 'link', text: 'beispiel.de/seite', an: false })).toEqual({ art: 'link', text: 'https://beispiel.de/seite' });
    expect(wertAusEingabe({ art: 'link', text: 'kein link', an: false })).toEqual({ fehler: 'link' });
    expect(wertAusEingabe({ art: 'zahl', text: ' ', an: false })).toEqual({ fehler: 'ohneWert' });
    expect(wertAusEingabe({ art: 'link', text: '', an: false })).toEqual({ fehler: 'ohneWert' });
    expect(wertAusEingabe({ art: 'text', text: '', an: false })).toEqual({ art: 'text', text: '' });
    expect(wertAusEingabe({ art: 'janein', text: '', an: true })).toEqual({ art: 'janein', an: true });
    expect(wertAusEingabe({ art: 'liste', text: 'Mehl, Zucker,, Eier ', an: false })).toEqual({ art: 'liste', eintraege: ['Mehl', 'Zucker', 'Eier'] });
    expect(linkAusEingabe('mailto:post@example.org')).toBe('mailto:post@example.org');
  });

  it('ein Wert bleibt eine Zeile, auch aus der Ablage', () => {
    expect(einzeilig('erste Zeile\r\n  zweite\tZeile ')).toBe('erste Zeile zweite Zeile');
    expect(listeAusEingabe('a\nb, c')).toEqual(['a b', 'c']);
    expect(einzeilig('eins\u2028zwei\u2029drei\u0085vier\u0080fünf')).toBe('eins zwei drei vier fünf');
    const wert = wertAusEingabe({ art: 'text', text: 'oben\nunten', an: false });
    expect(wert).toEqual({ art: 'text', text: 'oben unten' });
    if ('fehler' in wert) return;
    const neu = eigenschaftSetzen(SEITE, 'status', wert);
    expect(neu).toBe(SEITE.replace('status: offen', 'status: oben unten'));
  });

  it('Namen neuer Eigenschaften', () => {
    expect(nameFehler('  ', [])).toBe('leer');
    expect(nameFehler('tags', [])).toBe('seitenfeld');
    expect(nameFehler('status', ['status'])).toBe('doppelt');
    expect(nameFehler('a: b', [])).toBe('zeichen');
    expect(nameFehler('-x', [])).toBe('zeichen');
    expect(nameFehler(' Fällig am ', [])).toBeNull();
    expect(eingabeFehlerText('zahl', ' drei ')).toBe('"drei" ist keine Zahl.');
    expect(eingabeFehlerText('seitenfeld', 'tags')).toContain('oben auf der Seite');
    expect(eingabeFehlerText('link', ' kein link ')).toBe('"kein link" ist kein Link. Ein Link beginnt mit https://, http:// oder mailto:.');
    expect(eingabeFehlerText('ohneWert', '')).toBe('Gib einen Wert ein.');
  });
});
