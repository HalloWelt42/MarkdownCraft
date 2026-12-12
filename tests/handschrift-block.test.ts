/**
 *, Stufe 6: Handschrift-Block in Textseiten, Links und Begriffe auf Notizen. Rundlauf des Blocks (ein normales
 * Bild auf eine `.handschrift.svg`), Bild der Notiz (nur die beschriebene Fläche, in den Farben des Schemas, mit Titel),
 * Ansicht im Editor (Tipp öffnet, keine Fläche über der Auswahl, leere und fehlende Notiz), Slash-Einträge, Umbenennen
 * und Verschieben (Bilder, Wiki-Links und Begriffe ziehen mit) und das Bild im PDF.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Editor } from '@tiptap/core';
import { OrdnerArbeitsbereich, FAEHIGKEITEN_ORDNER } from '../src/ablage/gemeinsam';
import type { HandschriftAnbindung } from '../src/editor/vertrag';
import { istNotizVerweis } from '../src/editor/erweiterungen/medien/ansichten/handschrift';
import { medienPaket } from '../src/editor/erweiterungen/medien';
import { blattSchreiben } from '../src/handschrift/format/svg';
import { neuesBlatt, strichGestuft, type Strich } from '../src/handschrift/modell';
import { VORGABEN } from '../src/handschrift/vorgaben';
import { inhaltsRahmen, notizBild } from '../src/handschrift/vorschau';
import { malfarben } from '../src/handschrift/zeichnen/farben';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { BEGRIFFE_DATEI } from '../src/kern/begriffe/tabelle';
import { zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { handschriftZielNachUmzug, linksAnpassen } from '../src/kern/links';
import { schemaNach } from '../src/themen/schemata';
import { attrappe, adressenAttrappe } from './ablage-attrappe';
import { editorBauen, kontextAttrappe, rundlauf, warten, type Attrappe } from './medien-hilfen';

function strich(x: number, y: number, werkzeug: Strich['werkzeug'] = 'fueller', farbe = 'text'): Strich {
  return strichGestuft({
    id: `s-${x}-${y}-${werkzeug}`, werkzeug, farbe, staerke: werkzeug === 'marker' ? 18 : 3.5, beginn: 1_764_700_000_000, ohneDruck: false,
    punkte: [{ x, y, t: 0, druck: 0.5, azimut: 0.5, hoehe: 1.2 }, { x: x + 160, y: y + 4, t: 30, druck: 0.6, azimut: 0.5, hoehe: 1.2 }],
  });
}

function blattText(...striche: Strich[]): string {
  const b = neuesBlatt();
  b.striche.push(...striche);
  return blattSchreiben(b);
}

const KODIERT = new TextEncoder();

beforeEach(() => {
  zuruecksetzen();
  localStorage.clear();
});

describe('Format: der Block ist ein normales Bild', () => {
  it('Rundlauf mit Breite, Ausrichtung, Unterschrift und Pfad außerhalb der Seite, byte-genau', () => {
    const ed = editorBauen();
    for (const md of [
      '![Skizze Regal](assets/Skizze%20Regal.handschrift.svg "width=60")',
      '![Skizze Regal](<../Handschrift/Skizze Regal.handschrift.svg> "width=60; align=center")',
      '![Besprechung](../Handschrift/Besprechung/seite-3f2a.handschrift.svg "width=40; align=right; caption=Seite 3")',
      '![](assets/Handschrift-1.handschrift.svg)',
    ]) {
      expect(rundlauf(ed, md)).toBe(md.replace('; align=center', ''));
    }
  });

  it('erkennt Verweise auf Notizen, auch kodiert, nie Datenadressen oder andere SVG', () => {
    expect(istNotizVerweis('assets/Skizze%20Regal.handschrift.svg')).toBe(true);
    expect(istNotizVerweis('../Handschrift/X.HANDSCHRIFT.SVG?v=2#a')).toBe(true);
    expect(istNotizVerweis('assets/skizze.excalidraw.svg')).toBe(false);
    expect(istNotizVerweis('assets/bild.svg')).toBe(false);
    expect(istNotizVerweis('data:image/svg+xml,x.handschrift.svg')).toBe(false);
    expect(istNotizVerweis(null)).toBe(false);
  });
});

describe('Bild der Notiz', () => {
  it('zeigt nur die beschriebene Fläche mit Rand, ein leeres Blatt ergibt kein Bild', () => {
    const b = neuesBlatt();
    expect(notizBild(b, { farben: { art: 'schema' } })).toBeNull();
    b.striche.push(strich(300, 500), strich(320, 700));
    const r = inhaltsRahmen(b)!;
    expect(r.x0).toBeGreaterThan(200);
    expect(r.y0).toBeGreaterThan(400);
    expect(r.x0).toBeLessThan(300 - VORGABEN.vorschau.bildRand + 1);
    const bild = notizBild(b, { farben: { art: 'schema' }, titel: 'Skizze <Regal> & "Flur"' })!;
    expect(bild.breite).toBeCloseTo(r.x1 - r.x0);
    expect(bild.svg).toContain(`viewBox="${Math.round(r.x0 * 100) / 100} `);
    expect(bild.svg).toContain('<title>Skizze &lt;Regal&gt; &amp; &quot;Flur&quot;</title>');
    expect(bild.svg).toContain('var(--kt-text');
    // Ohne Papier: keine Linien im Block.
    expect(bild.svg).not.toContain('kt:papier');
  });

  it('der Rand wächst mit dem breitesten Marker und bleibt im Blatt', () => {
    const b = neuesBlatt();
    b.striche.push(strich(5, 5, 'marker', 'mark-gelb'));
    const r = inhaltsRahmen(b)!;
    expect(r.x0).toBe(0);
    expect(r.y0).toBe(0);
    expect(r.y1).toBeGreaterThanOrEqual(9 + VORGABEN.vorschau.bildRand + 18 - 1);
  });

  it('mit festen Farben und Papier (Karte, PDF): keine Variablen, Marker durchscheinend', () => {
    const b = neuesBlatt();
    b.striche.push(strich(100, 200), strich(100, 260, 'marker', 'mark-gelb'), strich(100, 300, 'fueller', 'farbe-blau'));
    const werte = schemaNach('hell').farben;
    const bild = notizBild(b, { farben: { art: 'fest', mal: malfarben(werte), linie: werte['linie-stark'], flaeche: werte['flaeche-inhalt'] }, papier: true })!;
    expect(bild.svg).not.toContain('var(');
    expect(bild.svg).toContain(werte['farbe-blau']);
    expect(bild.svg).toMatch(/fill:rgba\(/);
    expect(bild.svg).toContain('kt:papier');
    // Als eigenständiges Bild (Karte, Satz) muss das SVG wohlgeformt sein, auch mit den Angaben des Papiers.
    const dok = new DOMParser().parseFromString(bild.svg, 'image/svg+xml');
    expect(dok.getElementsByTagName('parsererror').length).toBe(0);
  });
});

/** Anbindung der Hülle als Attrappe: zählt, was geöffnet und angelegt wird. */
function anbindung(nurLesen = false): HandschriftAnbindung & { geoeffnet: string[]; angelegt: number } {
  const a = {
    geoeffnet: [] as string[],
    angelegt: 0,
    anlegenMoeglich: () => !nurLesen,
    nurLesen: () => nurLesen,
    anlegen: async () => {
      a.angelegt++;
      return { verweis: 'assets/Handschrift.handschrift.svg', titel: 'Handschrift' };
    },
    waehlen: async () => ({ verweis: '../Handschrift/Ideen/Garten.handschrift.svg', titel: 'Garten' }),
    oeffnen: (verweis: string) => void a.geoeffnet.push(verweis),
  };
  return a;
}

function mitBlock(md: string, dateien: Record<string, string>, nurLesen = false): { ed: Editor; kontext: Attrappe; hs: ReturnType<typeof anbindung> } {
  const kontext = kontextAttrappe(Object.fromEntries(Object.entries(dateien).map(([k, v]) => [k, KODIERT.encode(v)])));
  const hs = anbindung(nurLesen);
  kontext.handschrift = hs;
  const ed = editorBauen(kontext);
  ed.commands.setContent(md, { contentType: 'markdown' });
  return { ed, kontext, hs };
}

let offen: Editor[] = [];
afterEach(() => {
  offen.forEach((e) => e.destroy());
  offen = [];
});

describe('Block im Editor', () => {
  const VOLL = blattText(strich(100, 200), strich(120, 260));

  it('baut mit einem Browser, der die Größe von Elementen beobachtet (die Griffe beobachten den fertigen Rahmen)', async () => {
    // Wie im Browser: observe nimmt nur Elemente an. Ohne Rahmen scheiterte der Aufbau, und der Editor fiel aus.
    vi.stubGlobal('ResizeObserver', class {
      observe(ziel: unknown) {
        if (!(ziel instanceof Element)) throw new TypeError("parameter 1 is not of type 'Element'.");
      }
      disconnect() {}
    });
    try {
      const { ed } = mitBlock('Eins\n\n![N](assets/x.handschrift.svg)\n\nZwei', { 'assets/x.handschrift.svg': VOLL });
      offen.push(ed);
      await warten();
      expect(ed.view.dom.querySelectorAll('figure.kt-hs-block .kt-medien-griff')).toHaveLength(4);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('zeigt das Bild der Notiz in den Farben des Schemas, mit Alt-Text als Titel', async () => {
    const { ed } = mitBlock('![Skizze Regal](assets/x.handschrift.svg "width=60")', { 'assets/x.handschrift.svg': VOLL });
    offen.push(ed);
    await warten();
    const figur = ed.view.dom.querySelector<HTMLElement>('figure.kt-hs-block')!;
    expect(figur.dataset.zustand).toBe('bild');
    // Fertig gelesen: der Druck wartet nicht mehr auf den Block.
    expect(figur.getAttribute('aria-busy')).toBeNull();
    expect(figur.querySelector('img')).toBeNull();
    const svg = figur.querySelector('.kt-hs-bild svg')!;
    expect(svg.getAttribute('aria-label')).toBe('Skizze Regal');
    expect(svg.innerHTML).toContain('var(--kt-text');
    expect(figur.querySelector<HTMLElement>('.kt-medium-rahmen')!.style.width).toBe('60%');
  });

  it('ein Tipp auf das Bild öffnet die Notiz, auch im Lesemodus', async () => {
    const { ed, hs } = mitBlock('![N](assets/x.handschrift.svg)', { 'assets/x.handschrift.svg': VOLL });
    offen.push(ed);
    await warten();
    ed.view.dom.querySelector<HTMLElement>('.kt-hs-bild')!.click();
    ed.setEditable(false);
    ed.view.dom.querySelector<HTMLElement>('.kt-hs-bild')!.click();
    expect(hs.geoeffnet).toEqual(['assets/x.handschrift.svg', 'assets/x.handschrift.svg']);
  });

  it('Auswahl: Leiste mit Stift, Größe und Löschen, Ausrichtung schreibt den Titel wie bei Bildern', async () => {
    const { ed, hs } = mitBlock('![N](assets/x.handschrift.svg)', { 'assets/x.handschrift.svg': VOLL });
    offen.push(ed);
    await warten();
    ed.commands.setNodeSelection(0);
    const figur = ed.view.dom.querySelector('figure')!;
    expect(figur.classList.contains('ProseMirror-selectednode')).toBe(true);
    const knoepfe = [...figur.querySelectorAll<HTMLButtonElement>('.kt-medien-leiste button')].filter((k) => !k.hidden).map((k) => k.title);
    expect(knoepfe).toEqual(['Mit dem Stift schreiben', 'Links', 'Mitte', 'Rechts', 'Bildunterschrift', 'Alt-Text', 'Herunterladen', 'Löschen']);
    [...figur.querySelectorAll<HTMLButtonElement>('.kt-medien-leiste button')].find((k) => k.title === 'Rechts')!.click();
    expect(ed.getMarkdown().trim()).toBe('![N](assets/x.handschrift.svg "align=right")');
    [...figur.querySelectorAll<HTMLButtonElement>('.kt-medien-leiste button')].find((k) => k.title === 'Mit dem Stift schreiben')!.click();
    expect(hs.geoeffnet).toEqual(['assets/x.handschrift.svg']);
    // Griffe wie beim Bild als Block: vier Ecken.
    expect(figur.querySelectorAll('.kt-medien-griff').length).toBe(4);
  });

  it('am Telefon: nur ansehen, kein Eintrag zum Anlegen', async () => {
    const { ed } = mitBlock('![N](assets/x.handschrift.svg)', { 'assets/x.handschrift.svg': VOLL }, true);
    offen.push(ed);
    await warten();
    const titel = [...ed.view.dom.querySelectorAll<HTMLButtonElement>('.kt-medien-leiste button')].filter((k) => !k.hidden).map((k) => k.title);
    expect(titel).toContain('Notiz ansehen');
    expect(titel).not.toContain('Mit dem Stift schreiben');
    const kontext = kontextAttrappe();
    kontext.handschrift = anbindung(true);
    expect(medienPaket(kontext).slash.map((e) => e.id).filter((id) => id.includes('handschrift'))).toEqual(['medien-handschrift-einbinden']);
  });

  it('leere, fehlende und unlesbare Notiz: ruhiger Hinweis, die leere öffnet beim Tippen', async () => {
    const { ed, hs } = mitBlock('![A](assets/leer.handschrift.svg)\n\n![B](assets/weg.handschrift.svg)\n\n![C](assets/kaputt.handschrift.svg)', {
      'assets/leer.handschrift.svg': blattText(),
      'assets/kaputt.handschrift.svg': '<svg><g',
    });
    offen.push(ed);
    await warten();
    const [leer, weg, kaputt] = [...ed.view.dom.querySelectorAll<HTMLElement>('figure.kt-hs-block')];
    expect([leer.dataset.zustand, weg.dataset.zustand, kaputt.dataset.zustand]).toEqual(['leer', 'fehlt', 'unlesbar']);
    expect(leer.textContent).toContain('Leere Notiz');
    expect(weg.textContent).toContain('Notiz nicht gefunden: assets/weg.handschrift.svg');
    leer.querySelector<HTMLElement>('.kt-hs-hinweis')!.click();
    weg.querySelector<HTMLElement>('.kt-hs-hinweis')!.click();
    expect(hs.geoeffnet).toEqual(['assets/leer.handschrift.svg']);
    // Gegenprüfung: Auf Papier entfällt die leere Notiz wie im PDF, die anderen Hinweise bleiben.
    const { bedienungEntfernen } = await import('../src/oberflaeche/druck/aufbereiten');
    const abzug = ed.view.dom.cloneNode(true) as HTMLElement;
    bedienungEntfernen(abzug);
    expect([...abzug.querySelectorAll<HTMLElement>('figure.kt-hs-block')].map((f) => f.dataset.zustand)).toEqual(['fehlt', 'unlesbar']);
  });

  it('wechselt die Quelle zwischen Bild und Notiz, baut die Ansicht neu', async () => {
    const { ed } = mitBlock('![N](assets/b.png)', { 'assets/x.handschrift.svg': VOLL });
    offen.push(ed);
    await warten();
    expect(ed.view.dom.querySelector('img.kt-bild-anzeige')).not.toBeNull();
    ed.commands.command(({ tr }) => {
      tr.setNodeAttribute(0, 'src', 'assets/x.handschrift.svg');
      return true;
    });
    await warten();
    expect(ed.view.dom.querySelector('img.kt-bild-anzeige')).toBeNull();
    expect(ed.view.dom.querySelector('figure.kt-hs-block')).not.toBeNull();
  });

  it('Slash "Handschrift" legt an, fügt mit Breite 60 ein und öffnet; "Handschrift einbinden" fügt die gewählte ein', async () => {
    const { ed, hs } = mitBlock('', {});
    offen.push(ed);
    const eintraege = ed.extensionManager.extensions.length ? medienPaket(Object.assign(kontextAttrappe(), { handschrift: hs })).slash : [];
    const neu = eintraege.find((e) => e.id === 'medien-handschrift')!;
    const einbinden = eintraege.find((e) => e.id === 'medien-handschrift-einbinden')!;
    expect([neu.titel, einbinden.titel]).toEqual(['Handschrift', 'Handschrift einbinden']);
    neu.ausfuehren(ed, { from: 1, to: 1 });
    await warten();
    expect(hs.angelegt).toBe(1);
    expect(hs.geoeffnet).toEqual(['assets/Handschrift.handschrift.svg']);
    einbinden.ausfuehren(ed, { from: ed.state.doc.content.size, to: ed.state.doc.content.size });
    await warten();
    expect(ed.getMarkdown()).toContain('![Handschrift](assets/Handschrift.handschrift.svg "width=60")');
    expect(ed.getMarkdown()).toContain('![Garten](../Handschrift/Ideen/Garten.handschrift.svg "width=60")');
  });
});

async function kernMit(dateien: Record<string, string>) {
  const fs = await attrappe(dateien).bereit();
  const bereich = new OrdnerArbeitsbereich({
    id: `b-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
  });
  const kern = new ArbeitsbereichKern(new EreignisBus<KernEreignisse>());
  await kern.oeffnen(bereich);
  return { fs, kern };
}

describe('Umbenennen und Verschieben: Bilder, Wiki-Links und Begriffe ziehen mit', () => {
  const BLATT = blattText(strich(100, 200));
  const KOPF = '| Begriff | Ziel | Varianten | Beschreibung |\n|---|---|---|---|\n';
  const bestand = () => ({
    'Projekte/Regal.md': '# Regal\n\n![Skizze](../Handschrift/Skizze.handschrift.svg "width=60")\n\nSiehe [[~handschrift/Skizze]], [[~handschrift/Ideen/Garten|Garten]] und [[~handschrift/Besprechung#Seite 3]].\n',
    'Projekte/Regal/assets/Eigen.handschrift.svg': BLATT,
    'Handschrift/Skizze.handschrift.svg': BLATT,
    'Handschrift/Ideen/Garten.handschrift.svg': BLATT,
    'Handschrift/Besprechung/heft.json': '{\n  "fassung": 1,\n  "format": "a5",\n  "lage": "hoch",\n  "papier": { "art": "liniert", "zeilenhoehe": 72 },\n  "seiten": [\n    "seite-1.handschrift.svg"\n  ]\n}\n',
    'Handschrift/Besprechung/seite-1.handschrift.svg': BLATT,
    [BEGRIFFE_DATEI]: `${KOPF}| Regalskizze | ~handschrift/Skizze | Skizze Regal | Maße |\n| Gartenideen | ~handschrift/Ideen/Garten | | |\n`,
  });

  it('reine Regel: Blatt, Ordner mit Anker, nach außerhalb, unbetroffen', () => {
    const umzug = (p: string) => ({ 'Handschrift/Skizze.handschrift.svg': 'Handschrift/Regal.handschrift.svg', 'Handschrift/Ideen': 'Handschrift/Garten', 'Handschrift/Raus.handschrift.svg': 'Projekte/Raus.handschrift.svg' } as Record<string, string>)[p]
      ?? (p.startsWith('Handschrift/Ideen/') ? p.replace('Handschrift/Ideen/', 'Handschrift/Garten/') : null);
    expect(handschriftZielNachUmzug('~handschrift/Skizze', umzug)).toBe('~handschrift/Regal');
    expect(handschriftZielNachUmzug('~handschrift/Ideen#Seite 2', umzug)).toBe('~handschrift/Garten#Seite 2');
    expect(handschriftZielNachUmzug('~handschrift/Ideen/Garten', umzug)).toBe('~handschrift/Garten/Garten');
    expect(handschriftZielNachUmzug('~handschrift/Raus', umzug)).toBe('Projekte/Raus');
    expect(handschriftZielNachUmzug('~handschrift/Anderes', umzug)).toBeNull();
    expect(handschriftZielNachUmzug('Projekte/Regal', umzug)).toBeNull();
    // Im Text: nur der Zielteil, eigener Text bleibt; ein maskiertes Ziel bleibt unberührt.
    const text = 'A [[~handschrift/Skizze|meine Skizze]] B [[~handschrift/Skiz\\]ze]] C [[Skizze]]';
    expect(linksAnpassen(text, { altBasis: 'S.md', neuBasis: 'S.md', umzug }).text).toBe('A [[~handschrift/Regal|meine Skizze]] B [[~handschrift/Skiz\\]ze]] C [[Skizze]]');
  });

  it('Blatt umbenennen: Bild, Wiki-Link und Begriff zeigen auf den neuen Namen, die Folgen zählen jede Seite einmal', async () => {
    const { kern, fs } = await kernMit(bestand());
    const folgen = kern.folgenUmbenennen('Handschrift/Skizze.handschrift.svg', 'Regal Flur');
    expect(folgen.verweise).toEqual([{ pfad: 'Projekte/Regal.md', anzahl: 2 }]);
    const r = await kern.umbenennen('Handschrift/Skizze.handschrift.svg', 'Regal Flur');
    expect(r.ok && r.wert).toBe('Handschrift/Regal Flur.handschrift.svg');
    expect(fs.lesen('Projekte/Regal.md')).toBe(
      '# Regal\n\n![Skizze](../Handschrift/Regal%20Flur.handschrift.svg "width=60")\n\nSiehe [[~handschrift/Regal Flur]], [[~handschrift/Ideen/Garten|Garten]] und [[~handschrift/Besprechung#Seite 3]].\n',
    );
    expect(fs.lesen(BEGRIFFE_DATEI)).toContain('| Regalskizze | ~handschrift/Regal Flur | Skizze Regal | Maße |');
    expect(kern.begriffe.aufloesen('Regalskizze')).toMatchObject({ art: 'handschrift', pfad: 'Handschrift/Regal Flur.handschrift.svg' });
  });

  it('Stapel und Heft umbenennen: Links auf Blätter darin und auf Heftseiten ziehen mit', async () => {
    const { kern, fs } = await kernMit(bestand());
    expect((await kern.umbenennen('Handschrift/Ideen', 'Garten und Urlaub')).ok).toBe(true);
    expect((await kern.umbenennen('Handschrift/Besprechung', 'Sitzung')).ok).toBe(true);
    const text = fs.lesen('Projekte/Regal.md');
    expect(text).toContain('[[~handschrift/Garten und Urlaub/Garten|Garten]]');
    expect(text).toContain('[[~handschrift/Sitzung#Seite 3]]');
    expect(fs.lesen(BEGRIFFE_DATEI)).toContain('| Gartenideen | ~handschrift/Garten und Urlaub/Garten | | |');
  });

  it('Blatt auf einen Stapel legen: das Bild der Textseite folgt', async () => {
    const { kern, fs } = await kernMit(bestand());
    const r = await kern.verschieben('Handschrift/Skizze.handschrift.svg', 'Handschrift/Ideen', 0);
    expect(r.ok).toBe(true);
    const text = fs.lesen('Projekte/Regal.md') ?? '';
    expect(text).toContain('![Skizze](../Handschrift/Ideen/Skizze.handschrift.svg "width=60")');
    expect(text).toContain('[[~handschrift/Ideen/Skizze]]');
  });

  it('Seite mit eigenem Anhangordner verschieben: das Bild der Notiz im Anhang bleibt gültig', async () => {
    const dateien = { ...bestand(), 'Projekte/Regal.md': '![Eigen](Regal/assets/Eigen.handschrift.svg)\n', 'Ziel.md': '' };
    const { kern, fs } = await kernMit(dateien);
    const r = await kern.verschieben('Projekte/Regal.md', 'Ziel.md');
    expect(r.ok && r.wert).toBe('Ziel/Regal.md');
    expect(fs.lesen('Ziel/Regal.md')).toBe('![Eigen](Regal/assets/Eigen.handschrift.svg)\n');
    expect(fs.lesen('Ziel/Regal/assets/Eigen.handschrift.svg')).toBe(BLATT);
  });
});

describe('PDF: das Bild der Notiz kommt als SVG mit Titel in den Satz', () => {
  it('liest die Notiz, zeichnet sie in hellen Farben ohne Papier, Alternativtext ist der Titel', async () => {
    const { bildAufbereiten } = await import('../src/pdf/aufbereiten/medien');
    const { satzBild: handschriftFuerSatz } = await import('../src/handschrift/satzbild');
    const abgelegt: { art: string; daten: Uint8Array }[] = [];
    const arbeit = {
      umgebung: { anhangLesen: async () => KODIERT.encode(blattText(strich(100, 200), strich(100, 300, 'fueller', 'farbe-blau'))), handschrift: handschriftFuerSatz },
      bericht: [],
      satzbreitePt: 450,
      satzhoehePt: 700,
      ablegen: (_ordner: string, art: string, daten: Uint8Array) => {
        abgelegt.push({ art, daten });
        return `bilder/${abgelegt.length}.${art}`;
      },
    };
    const block = await bildAufbereiten({ type: 'image', attrs: { src: 'assets/Skizze.handschrift.svg', alt: 'Skizze Regal', breite: 60 } }, arbeit as never);
    expect(block).toMatchObject({ art: 'abbildung', alt: 'Skizze Regal', breite: 60, datei: 'bilder/1.svg' });
    const svg = new TextDecoder().decode(abgelegt[0].daten);
    expect(svg).toContain('<title>Skizze Regal</title>');
    expect(svg).not.toContain('var(');
    expect(svg).not.toContain('kt:papier');
    expect(svg).toContain(schemaNach('hell').farben['farbe-blau']);
  });

  it('eine leere Notiz entfällt im Satz, eine unlesbare kommt als Datei (Gegenprüfung)', async () => {
    // Vorher kam die leere Notiz als ganzes leeres Blatt mit Linien in den Satz; im Editor steht dort nur ein Hinweis.
    const { bildAufbereiten } = await import('../src/pdf/aufbereiten/medien');
    const { satzBild } = await import('../src/handschrift/satzbild');
    const arbeitMit = (text: string, abgelegt: string[]) => ({
      umgebung: { anhangLesen: async () => KODIERT.encode(text), handschrift: satzBild },
      bericht: [],
      satzbreitePt: 450,
      satzhoehePt: 700,
      ablegen: (_ordner: string, art: string) => {
        abgelegt.push(art);
        return `bilder/${abgelegt.length}.${art}`;
      },
    });
    const leer: string[] = [];
    const k = { type: 'image', attrs: { src: 'assets/Leer.handschrift.svg', alt: 'Leer', breite: 60 } };
    expect(await bildAufbereiten(k, arbeitMit(blattSchreiben(neuesBlatt()), leer) as never)).toBeNull();
    expect(leer).toEqual([]);
    expect(satzBild('kein svg', 'x')).toBeNull();
  });
});

void vi;

describe('Kontextmenü: Einfügen an einer leeren Zeile', () => {
  it('bietet Handschrift und Einbinden nur an einer leeren Zeile, der Block ersetzt sie', async () => {
    const { kontextBeitraege } = await import('../src/editor/kontextbeitrag');
    const { ed, hs } = mitBlock('Text davor\n\n', {});
    offen.push(ed);
    ed.commands.setContent({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Text' }] }, { type: 'paragraph' }] });
    const imText = kontextBeitraege(ed, { pos: 2, ziel: null, finger: false });
    expect(imText.find((a) => a.titel === 'Einfügen')).toBeUndefined();
    const leer = ed.state.doc.child(0).nodeSize + 1;
    const abschnitt = kontextBeitraege(ed, { pos: leer, ziel: null, finger: true }).find((a) => a.titel === 'Einfügen')!;
    expect(abschnitt.teile.map((t) => (t as { titel: string }).titel)).toEqual(['Handschrift', 'Handschrift einbinden']);
    (abschnitt.teile[0] as { aktion: () => void }).aktion();
    await warten();
    expect(hs.geoeffnet).toEqual(['assets/Handschrift.handschrift.svg']);
    expect(ed.getMarkdown().trim()).toBe('Text\n\n![Handschrift](assets/Handschrift.handschrift.svg "width=60")');
  });
  it('nicht in einer leeren Tabellenzelle, dort passt kein Block', async () => {
    const { kontextBeitraege } = await import('../src/editor/kontextbeitrag');
    const { erstelleEditor } = await import('../src/editor');
    // Der ganze Editor, mit Tabellen (eine Zelle hält genau einen Absatz).
    const kontext = kontextAttrappe();
    kontext.handschrift = anbindung(false);
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const k = erstelleEditor(ziel, '| A | B |\n| --- | --- |\n|  | x |\n', kontext);
    const ed = k.tiptap;
    expect(ed.state.doc.firstChild?.type.name).toBe('table');
    let zelle = -1;
    ed.state.doc.descendants((k, p) => {
      if (zelle < 0 && k.type.name === 'paragraph' && k.content.size === 0) zelle = p + 1;
    });
    expect(zelle).toBeGreaterThan(0);
    expect(kontextBeitraege(ed, { pos: zelle, ziel: null, finger: false }).find((a) => a.titel === 'Einfügen')).toBeUndefined();
    k.zerstoeren();
    ziel.remove();
  });
});
