/**
 * Befunde aus dem Browsertest der Hülle (Runde 3): keine doppelte Unterseiten-Liste, Fußtext der Startseite je
 * nach Speichern, schmale Ränder auf dem Telefon, aktiv nur, was offen ist, "Neuer Begriff" nur einmal.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hatUnterseitenBlock } from '../src/oberflaeche/logik/text';
import { T } from '../src/texte/huelle';
import { ABLAGE_TEXTE } from '../src/texte/kern';

const quelle = (pfad: string) => readFileSync(join('src', 'oberflaeche', pfad), 'utf-8');

/** Regeln innerhalb von `@media (max-width: 48rem) { ... }` eines Stils (eine Ebene tief). */
function telefonRegeln(css: string): string {
  const teile: string[] = [];
  const muster = /@media \(max-width: 48rem\) \{/g;
  for (let m = muster.exec(css); m; m = muster.exec(css)) {
    let tiefe = 1;
    let i = m.index + m[0].length;
    const start = i;
    for (; i < css.length && tiefe > 0; i++) {
      if (css[i] === '{') tiefe++;
      else if (css[i] === '}') tiefe--;
    }
    teile.push(css.slice(start, i - 1));
  }
  return teile.join('\n');
}

describe('Unterseiten-Block erkennen (keine doppelte Liste am Seitenende)', () => {
  it('findet den Block mitten im Text', () => {
    expect(hatUnterseitenBlock('# Titel\n\nText\n\n<!-- kt:unterseiten -->\n- [[A]]\n<!-- /kt:unterseiten -->\n')).toBe(true);
  });

  it('findet ihn auch mit Vorspann, CRLF und bis zu drei Leerzeichen Einzug', () => {
    expect(hatUnterseitenBlock('---\ntitle: X\n---\r\n   <!-- kt:unterseiten -->\r\n<!-- /kt:unterseiten -->\r\n')).toBe(true);
  });

  it('übersieht die Marke im Code-Zaun, im Text und ohne eigenen Block', () => {
    expect(hatUnterseitenBlock('```\n<!-- kt:unterseiten -->\n```\n')).toBe(false);
    expect(hatUnterseitenBlock('Die Marke <!-- kt:unterseiten --> steht im Satz.')).toBe(false);
    expect(hatUnterseitenBlock('Nur Text')).toBe(false);
  });

  it('zählt wie beim Lesen nur einen vollständigen Block mit Endmarke', () => {
    expect(hatUnterseitenBlock('Text\n\n<!-- kt:unterseiten -->\n- [[A]]\n')).toBe(false);
    expect(hatUnterseitenBlock('    <!-- kt:unterseiten -->\n<!-- /kt:unterseiten -->\n')).toBe(false);
  });

  it('Seite reicht das Ergebnis an die Fußliste, die dann nur "+ Unterseite" zeigt', () => {
    expect(quelle('seite/Seite.svelte')).toContain('ohneListe={mitUnterseitenBlock}');
    const fuss = quelle('seite/Unterseiten.svelte');
    expect(fuss).toMatch(/kinder = \$derived\(ohneListe \? \[\]/);
    expect(fuss).toContain('T.seite.unterseiteNeu');
  });
});

describe('Speicher auf der Startseite (so, wie man es sagt)', () => {
  it('nur Lokal: wo die Texte liegen (in der App: auf diesem Rechner)', () => {
    expect(T.app.lokal).toBe('Deine Texte liegen in diesem Browser und in den Ordnern, die du öffnest. Ein Konto oder Server brauchst du nicht.');
  });

  it('mit zentralen Speichern: deren Namen, auf allen Geräten', () => {
    expect(T.app.mitZentral(['Cloud', 'NAS'])).toBe(
      'Was du in diesem Browser anlegst, siehst du nur hier. Was unter Cloud und NAS liegt, siehst du auf allen Geräten.',
    );
    expect(T.app.mitZentral(['NAS'])).toBe('Was du in diesem Browser anlegst, siehst du nur hier. Was unter NAS liegt, siehst du auf allen Geräten.');
    expect(T.app.mitZentral(['A', 'B', 'C'])).toContain('unter A, B und C liegt');
  });

  it('die Startseite nennt den Speicher mit einem Wort und sagt kurz, wo er gilt', () => {
    const start = quelle('start/Startseite.svelte');
    // Name und Unterzeile kommen vom Speicher selbst, so heißen sie im Wechsler genauso.
    expect(start).toContain('<strong>{sp.name}</strong><span>{sp.ort}</span>');
    expect(ABLAGE_TEXTE.lokalName).toBe('Dieser Browser');
    expect([ABLAGE_TEXTE.lokalOrt, ABLAGE_TEXTE.zentralOrt]).toEqual(['Nur hier', 'Auf allen Geräten']);
  });
});

describe('Texte der Startseite, wie man sie einem Kollegen sagt', () => {
  /** Jeder Satz, den die Startseite und ihre Einstellung neu schreiben; Funktionen mit Beispielwerten. */
  const saetze: Record<string, string> = {
    ordnerOeffnenText: T.start.ordnerOeffnenText,
    dateiOeffnenText: T.start.dateiOeffnenText,
    dateiKopieText: T.start.dateiKopieText,
    browserText: T.start.browserText,
    appBereichText: T.start.appBereichText,
    zentralBereichText: T.start.zentralBereichText(['Cloud', 'NAS']),
    neuesDokumentText: T.start.neuesDokumentText,
    neuesDokumentGesichert: T.start.neuesDokumentGesichert,
    hilfeText: T.start.hilfeText,
    ablegenText: T.start.ablegenText,
    ablegenDateiText: T.start.ablegenDateiText,
    vergessenGemeldet: T.start.vergessenGemeldet,
    nurTextdateien: T.einzel.nurTextdateien,
    ordnerNurKopie: T.einzel.ordnerNurKopie,
    startAnzahl: T.einstellungen.startAnzahl,
    startAnzahlText: T.einstellungen.startAnzahlText,
    mitZentral: T.app.mitZentral(['Cloud']),
    lokal: T.app.lokal,
  };

  it('kein Etikett mit Doppelpunkt, kein Semikolon, keine gestelzten Wörter, kein tun oder machen', () => {
    const verboten = /[:;]|\b(Fassung|Weg|Wege|Ablage|bereitsteh\w*|Sammlung|tun|tust|machen|macht|dieses Gerät\w*)\b/i;
    for (const [name, satz] of Object.entries(saetze)) expect(satz, name).not.toMatch(verboten);
  });

  it('die Erklärsätze reden mit dir, kein Ding und keine Taste handelt', () => {
    for (const name of ['ordnerOeffnenText', 'dateiOeffnenText', 'dateiKopieText', 'browserText', 'appBereichText', 'zentralBereichText',
      'neuesDokumentText', 'neuesDokumentGesichert', 'hilfeText', 'ablegenText', 'nurTextdateien', 'ordnerNurKopie']) {
      expect(saetze[name], name).toMatch(/\bdu\b|\bleg\b/i);
      expect(saetze[name], name).not.toMatch(/^MarkdownCraft \w+t\b|Ein Bereich ist/);
    }
  });

  it('ein Satz für alle zentralen Speicher, mit "oder"', () => {
    expect(T.start.zentralBereichText(['Cloud', 'NAS'])).toBe('Legst du ihn unter Cloud oder NAS an, siehst du ihn auf allen Geräten.');
    expect(quelle('start/Startseite.svelte')).toContain('T.start.zentralBereichText(zentrale)');
  });

  it('die Sicherung eines neuen Dokuments nennt den Ort beim Namen (in der App: auf diesem Rechner)', () => {
    expect(T.start.neuesDokumentGesichert).toBe('Du schreibst sofort los. Bis du einen Ort wählst, ist es in diesem Browser gesichert.');
    // Der Ort kommt als Platzhalter aus orte.ts, im Katalog.
    expect(JSON.parse(readFileSync('src/sprachen/de/huelle.json', 'utf-8'))['T.start.neuesDokumentGesichert']).toContain('ist es {hier} gesichert');
  });
});

describe('Keine toten Texte der Startseite', () => {
  it('jeder Text unter T.start steht in der Oberfläche', () => {
    const dateien = ['start/Startseite.svelte', 'start/StartListe.svelte', 'start/PapierkorbBlock.svelte', 'start/oeffnen.ts', 'dialoge/Einstellungen.svelte']
      .map(quelle).join('\n');
    const tot = Object.keys(T.start).filter((k) => !new RegExp(`T\\.start\\.${k}\\b`).test(dateien));
    expect(tot).toEqual([]);
  });
});

describe('Netz und "Neue Version" genau einmal im Kopf ohne Seite', () => {
  it('der Sonderkopf trägt den Hinweis, Begriffe und Handschrift setzen keinen eigenen dazu', () => {
    expect(quelle('kopf/Sonderkopf.svelte').match(/<Netzhinweis \/>/g)).toHaveLength(1);
    for (const datei of ['begriffe/Begriffe.svelte', 'handschrift/Uebersicht.svelte']) expect(quelle(datei), datei).not.toContain('Netzhinweis');
  });
});

describe('Telefon: ein schmaler Rand für Inhalt, Kopf und Leisten', () => {
  const app = quelle('App.svelte');
  const randRem = Number(/--kt-rand-telefon: ([\d.]+)rem;/.exec(app)?.[1]);

  it('der Rand ist 1rem und an genau einer Stelle festgelegt', () => {
    expect(randRem).toBe(1);
  });

  it('der Rand wird nur in App.svelte festgelegt, alle Flächen nutzen ihn', () => {
    const festlegungen = ['App.svelte', 'seite/Seite.svelte', 'begriffe/Begriffe.svelte', 'handschrift/Uebersicht.svelte', 'kopf/Seitenkopf.svelte',
      'kopf/Sonderkopf.svelte', 'seite/Statusleiste.svelte', 'Arbeitsflaeche.svelte'].filter((d) => /--kt-rand-telefon:/.test(quelle(d)));
    expect(festlegungen).toEqual(['App.svelte']);
  });

  const flaechen = ['seite/Seite.svelte', 'begriffe/Begriffe.svelte', 'handschrift/Uebersicht.svelte', 'kopf/Seitenkopf.svelte', 'kopf/Sonderkopf.svelte',
    'seite/Statusleiste.svelte', 'Arbeitsflaeche.svelte'];
  for (const datei of flaechen) {
    it(`${datei}: links und rechts derselbe Rand, ohne Griff-Rinne`, () => {
      const regeln = telefonRegeln(quelle(datei));
      expect(regeln, datei).toContain('var(--kt-rand-telefon)');
      expect(regeln, datei).not.toContain('--kt-griff-rinne');
      expect(regeln, datei).not.toMatch(/padding[^;]*--kt-abstand-4/);
    });
  }
});

describe('Aktiv nur, was offen ist', () => {
  it('Baum und Favoriten fragen dieselbe Stelle, die in Sonderansichten keine Seite nennt, außer der großen Datei', () => {
    const aktionen = readFileSync('src/oberflaeche/dienste/aktionen.ts', 'utf-8');
    expect(aktionen).toMatch(/export function sichtbareSeite\(\)[^{]*\{\s*if \(sitzung\.sonderansicht\?\.art === 'grosseDatei'\) return sitzung\.sonderansicht\.pfad;\s*return sitzung\.sonderansicht \? undefined : dokumente\.zustand\.aktuell\?\.pfad;/);
    for (const datei of ['leiste/Seitenbaum.svelte', 'leiste/Seitenleiste.svelte']) {
      const text = quelle(datei);
      expect(text, datei).toContain('aktivPfad = $derived(aktion.sichtbareSeite())');
      expect(text, datei).not.toContain('dokumente.zustand.aktuell?.pfad');
    }
  });
});

describe('Begriffe: "Neuer Begriff" steht genau einmal', () => {
  it('leer nur in der Mitte, sonst nur im Kopf', () => {
    const text = quelle('begriffe/Begriffe.svelte');
    expect(text).toContain('rechts={alle.length > 0 ? neu : undefined}');
    expect(text).toMatch(/\{#if alle\.length === 0\}[\s\S]*T\.begriffe\.neu[\s\S]*\{:else\}/);
  });
});

describe('Abschnitt in der Adresse', () => {
  it('Gliederung und Links im Text auf "#anker" schreiben den Abschnitt in die Adresse', () => {
    const aktionen = readFileSync('src/oberflaeche/dienste/aktionen.ts', 'utf-8');
    expect(aktionen).toMatch(/export function abschnittZeigen\(anker: string\): void \{\s*springen\(anker\);\s*sitzung\.adresseAnker = anker;/);
    expect(quelle('seite/Gliederung.svelte')).toContain('abschnittZeigen(anker)');
    expect(quelle('editorKontext.ts')).toContain("if (href.startsWith('#')) return abschnittZeigen(");
  });
});
