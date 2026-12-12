/**
 * Eine Handschrift-Notiz als Einzeldokument ohne Bereich. "Neues Dokument > Handschrift" öffnet ein leeres,
 * gültiges Blatt als Sicherung im Browser (entsteht erst mit der ersten Änderung), der Name trägt die Endung
 * `.handschrift.svg`, "Speichern unter" schlägt den Titel vor statt SVG-Text, und "Speichern unter" im Browser legt das
 * Blatt mit seinem Inhalt an.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { EntwurfBereich } from '../src/ablage/gemeinsam';
import { SicherungsBereich } from '../src/ablage/sicherung';
import { gut } from '../src/ablage/schnittstelle';
import { blattLesen } from '../src/handschrift/format/svg';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { ohneOrt } from '../src/kern/ohne-ort.svelte';
import { bereichSchliessen } from '../src/oberflaeche/dienste/aktionen';
import { dateinameVorschlag, einzeldateiZiele, einzeldateiZieleSetzen, neuesDokument } from '../src/oberflaeche/start/oeffnen';
import { T } from '../src/texte/huelle';

describe('Neue Handschrift-Notiz als Einzeldokument', () => {
  const vorher = einzeldateiZiele();
  afterEach(async () => {
    einzeldateiZieleSetzen(vorher);
    if (arbeitsbereich.zustand.bereich) await bereichSchliessen();
  });

  it('öffnet ein leeres, gültiges Blatt ohne Ort; unverändert liegt nichts im Speicher', async () => {
    const angelegt: string[] = [];
    einzeldateiZieleSetzen({ imSpeicherAnlegen: async (name) => (angelegt.push(name), gut(new EntwurfBereich('x', 'x'))) });
    expect(await neuesDokument('handschrift')).toBe(true);
    const bereich = arbeitsbereich.zustand.bereich;
    expect(bereich).toBeInstanceOf(SicherungsBereich);
    expect((bereich as SicherungsBereich).einzeldatei).toBe(`${T.schreibseite.ohneTitel}.handschrift.svg`);
    const dok = dokumente.zustand.aktuell;
    expect(dok).toMatchObject({ art: 'handschrift', titel: T.schreibseite.ohneTitel });
    expect(blattLesen(dok?.text ?? '').ok).toBe(true);
    expect(angelegt).toEqual([]);
    expect(dokumente.hatUngespeichertes()).toBe(false);
    expect(dateinameVorschlag()).toBe(`${T.schreibseite.ohneTitel}.handschrift.svg`);
  });

  it('sichert die erste Änderung als .handschrift.svg im Browser', async () => {
    let gesichert: { name: string; daten: Uint8Array } | undefined;
    einzeldateiZieleSetzen({ imSpeicherAnlegen: async (name, daten) => ((gesichert = { name, daten }), gut(new EntwurfBereich('s', 'S'))) });
    expect(await neuesDokument('handschrift')).toBe(true);
    const id = arbeitsbereich.zustand.bereich!.id;
    const text = dokumente.zustand.aktuell!.text.replace('</svg>', '<!-- Strich --></svg>');
    dokumente.geaendert(() => text);
    await dokumente.jetztSpeichern();
    expect(gesichert?.name).toBe(`${T.schreibseite.ohneTitel}.handschrift.svg`);
    expect(new TextDecoder().decode(gesichert?.daten)).toBe(text);
    expect(ohneOrt.ist(id)).toBe(true);
    ohneOrt.vergessen(id);
  });
});
