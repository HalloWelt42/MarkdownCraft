/**
 * Bestand aller Flächen, die über oder neben der Seite liegen: jede Regel mit `position: fixed` oder
 * `sticky`, jede mit `absolute` und eigener Ebene (`z-index`), jede Leiste (`<aside>`, `<nav>`) und jedes Element, das
 * ein Skript fest setzt. Jede muss hier stehen, mit der Art, wie sie den Meldungen Platz lässt, oder dem Grund, warum
 * sie keinen braucht. Eine neue Fläche ohne Eintrag macht den Test rot, ebenso ein Eintrag, dessen Anmeldung fehlt.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Tests laufen in der Wurzel der Arbeitskopie. */
const QUELLE = 'src';

/** Anmeldung am Element (Svelte-Aktion im öffnenden Tag). */
type Aktion = 'meldungenAusweichen' | 'leisteUnten' | 'spalteNeben' | 'hintergrundSchliesst';

type Eintrag =
  /** Svelte-Fläche: Jedes Element mit der Klasse `element` trägt alle `aktionen`. */
  | { element: string; aktionen: Aktion[] }
  /** Fläche aus einem Skript: `datei` enthält die Anmeldung `nachweis` (Ebene, Leiste unten, Lage). */
  | { datei: string; nachweis: string }
  /** Braucht keinen Platz; warum. */
  | { grund: string };

const AM_INHALT = 'Teil des Inhalts, rollt mit der Seite unter den Meldungen hervor';
const BEIM_ZIEHEN = 'Anzeige beim Ziehen, ohne Bedienung';
const SCHMUCK = 'Schmuck hinter dem Inhalt, ohne Bedienung';
const UEBER_MELDUNGEN = 'liegt über den Meldungen (Ebene über --kt-meldungen-ebene)';
const OBEN = 'steht oben; die Meldungen belegen höchstens die untere Hälfte';

/** Schlüssel: Datei (ab `src/`) und Selektor, `<aside>`/`<nav>` mit erster Klasse, Skriptzeile. */
const FLAECHEN: Record<string, Eintrag> = {
  // Editor: Ebenen über `ebeneOeffnen`, Lage über `lage.ts`, Leisten über `randleisten.ts`.
  'editor/erweiterungen/basis/links.css|.kt-link-anlegen': { datei: 'editor/erweiterungen/basis/links.ts', nachweis: 'ebeneOeffnen(' },
  'editor/erweiterungen/bloecke/bloecke.css|.kt-block-werkzeuge': { grund: AM_INHALT },
  'editor/erweiterungen/bloecke/bloecke.css|.kt-tabelle-griff, .kt-tabelle-rand': { grund: AM_INHALT },
  'editor/erweiterungen/bloecke/bloecke.css|.kt-tabelle-zell-toenung': { grund: 'Tönung der gewählten Zellen, ohne Bedienung' },
  'editor/erweiterungen/bloecke/bloecke.css|.kt-tabelle-zellwahl': { datei: 'editor/erweiterungen/bloecke/tabelle/griffe.ts', nachweis: 'leisteUntenOeffnen(' },
  'editor/erweiterungen/bloecke/bloecke.css|.kt-tabelle-vorschau': { grund: BEIM_ZIEHEN },
  'editor/erweiterungen/bloecke/bloecke.css|.kt-tabelle-einfuegelinie': { grund: BEIM_ZIEHEN },
  'editor/erweiterungen/bloecke/bloecke.css|.kt-tabelle-groesse-vorschau': { grund: BEIM_ZIEHEN },
  'editor/erweiterungen/bloecke/bloecke.css|.kt-tabelle-groesse-anzeige': { grund: BEIM_ZIEHEN },
  'editor/erweiterungen/bloecke/bloecke.css|.kt-tabelle-weg-vorschau': { grund: BEIM_ZIEHEN },
  'editor/erweiterungen/bloecke/formel/werkstatt.css|.kt-formel-werkstatt': {
    datei: 'editor/erweiterungen/bloecke/formel/werkstatt.ts',
    nachweis: 'ebeneOeffnen(wurzel, { grenzeUnten',
  },
  'editor/erweiterungen/bloecke/formel/werkstatt.css|.kt-fw-tastatur': { grund: 'innerhalb der Formel-Werkstatt, die mit ihrer Grenze angemeldet ist' },
  'editor/erweiterungen/medien/bedienung/emoji-auswahl.css|.kt-emoji-auswahl': { datei: 'editor/erweiterungen/medien/bedienung/emoji-auswahl.ts', nachweis: 'ebeneOeffnen(' },
  'editor/erweiterungen/medien/medien.css|.kt-medien-leiste': { grund: AM_INHALT },
  'editor/erweiterungen/medien/medien.css|.kt-medien-griff': { grund: AM_INHALT },
  'editor/erweiterungen/medien/medien.css|.kt-einbettung-angebot': { datei: 'editor/erweiterungen/medien/einbettung-angebot.ts', nachweis: 'ebeneOeffnen(' },
  'editor/erweiterungen/medien/medien.css|.kt-spalten-leiste-ort': { grund: AM_INHALT },
  'editor/erweiterungen/medien/medien.css|.kt-medien-dialog': { grund: UEBER_MELDUNGEN },
  'editor/erweiterungen/medien/medien.css|.kt-medien-vollbild': { grund: UEBER_MELDUNGEN },
  "editor/inhalt.css|.kt-inhalt[contenteditable='true'] :is(.kt-medium.ProseMirror-selectednode > .kt-medium-rahmen, .kt-quelltext-block.ausgewaehlt:not(.bearbeitet))::before":
    { grund: SCHMUCK },
  'editor/menues/Ausklappmenue.svelte|.ausklapp': { datei: 'editor/menues/Ausklappmenue.svelte', nachweis: 'ebeneOeffnen(' },
  'editor/menues/menues.css|.kt-schwebe-rahmen': { datei: 'editor/menues/schwebend.ts', nachweis: 'ebeneOeffnen(' },
  'editor/menues/menues.css|.kt-block-toenung': { grund: 'Tönung des gewählten Blocks, ohne Bedienung' },
  'editor/ziehen/ziehen.css|.kt-ablagelinie': { grund: BEIM_ZIEHEN },
  'editor/menues/lage.ts|element.style.position = \'fixed\';': { datei: 'editor/menues/lage.ts', nachweis: 'bereichOhneUnten(' },
  'editor/erweiterungen/bloecke/gemeinsam/schwebend.ts|el.style.position = \'fixed\';': {
    datei: 'editor/erweiterungen/bloecke/gemeinsam/schwebend.ts',
    nachweis: 'ebeneOeffnen(',
  },
  "editor/erweiterungen/bloecke/tabelle/raster.ts|huelle.style.cssText = 'position: fixed; left: 0; top: 0; visibility: hidden;';": {
    grund: 'unsichtbare Hülle zum Messen',
  },

  // Oberfläche: Anmeldung als Svelte-Aktion am Element.
  'oberflaeche/Arbeitsflaeche.svelte|.sprung:focus': { grund: 'Sprungmarke oben, nur solange sie den Fokus hat' },
  'oberflaeche/Arbeitsflaeche.svelte|.abdunkeln': { element: 'abdunkeln', aktionen: ['hintergrundSchliesst'] },
  'oberflaeche/Arbeitsflaeche.svelte|.suchen': { element: 'suchen', aktionen: ['meldungenAusweichen'] },
  'oberflaeche/kopf/RechtsklickMenue.svelte|.punkt': { grund: 'Punkt ohne Größe am Zeiger eines Rechtsklicks, an ihm hängt das Seitenmenü' },
  'oberflaeche/scan/ScanMappe.svelte|.leiste': { grund: OBEN },
  'oberflaeche/kalender/KalenderWerkzeuge.svelte|.werkzeuge': { element: 'werkzeuge', aktionen: ['leisteUnten'] },
  'oberflaeche/kalender/KalenderEbene.svelte|.alle': { grund: 'Liste in der Ebene des Blatts, liegt im Tagesfeld und rollt mit der Seite' },
  'oberflaeche/kalender/KalenderWerkzeuge.svelte|.zu': { element: 'zu', aktionen: ['leisteUnten'] },
  'oberflaeche/kalender/KalenderKopf.svelte|<nav pfad': { grund: OBEN },
  'oberflaeche/kalender/KalenderRand.svelte|.rand': { grund: 'Rahmen um das Blatt, lässt Zeiger durch (pointer-events: none)' },
  'oberflaeche/kalender/KalenderRand.svelte|.band': { grund: 'Lesezeichen oben am Blatt' },
  'oberflaeche/kalender/KalenderRand.svelte|.ecke': { grund: 'Eselsohr in der Ecke des Blatts, liegt mit dem Blatt unter der schwebenden Leiste' },
  'oberflaeche/kalender/KalenderRand.svelte|.laschen': { grund: 'Register am rechten Rand des Blatts, nicht über den Meldungen' },
  'oberflaeche/kalender/KalenderRand.svelte|<nav laschen': { grund: 'Register am rechten Rand des Blatts, nicht über den Meldungen' },
  'oberflaeche/scan/ScanKamera.svelte|.kamera': { element: 'kamera', aktionen: ['meldungenAusweichen'] },
  'oberflaeche/scan/ScanMappe.svelte|.grossansicht': { element: 'grossansicht', aktionen: ['meldungenAusweichen'] },
  'oberflaeche/scan/ScanTextSpalte.svelte|<aside textspalte': { grund: 'Teil der Großansicht, die mit ihrer Grenze angemeldet ist' },
  'oberflaeche/Meldungen.svelte|.meldungen': { grund: 'die Meldungen selbst' },
  'oberflaeche/Meldungen.svelte|.platz.klebt': { grund: 'Zeile im Stapel der Meldungen' },
  'oberflaeche/bausteine/Dialog.svelte|.hintergrund': { element: 'hintergrund', aktionen: ['meldungenAusweichen', 'hintergrundSchliesst'] },
  'oberflaeche/bausteine/Schwebend.svelte|.schwebend': { element: 'schwebend', aktionen: ['meldungenAusweichen'] },
  'oberflaeche/tonnotizen/AufnahmeLeiste.svelte|.aufnahme': { element: 'aufnahme', aktionen: ['leisteUnten'] },
  'oberflaeche/tonnotizen/HalteTaste.svelte|.hinweis': { grund: 'Hinweis über der gehaltenen Taste, ohne Bedienung' },
  'oberflaeche/tonnotizen/NotizenListe.svelte|.leiste': { grund: OBEN },
  'oberflaeche/tonnotizen/TonAbschnitt.svelte|.kopf': { grund: 'haftender Kopf im Rollfeld der angemeldeten Seitenleiste' },
  'oberflaeche/vorlesen/VorleseLeiste.svelte|.vorlesen': { element: 'vorlesen', aktionen: ['leisteUnten'] },
  'oberflaeche/dialoge/SeiteUebersetzen.svelte|.kopfzeile > div': { grund: 'Spaltenköpfe des Vergleichs, kleben oben in der Liste des Dialogs, der mit seiner Grenze angemeldet ist' },
  'oberflaeche/dialoge/Schnellsuche.svelte|.hintergrund': { element: 'hintergrund', aktionen: ['meldungenAusweichen', 'hintergrundSchliesst'] },
  'oberflaeche/druck/druck.css|.kt-druckansicht': { grund: 'nur beim Drucken' },
  "oberflaeche/handschrift/Kachel.svelte|.karte[data-art='blatt'] .papier.laenger::after": { grund: SCHMUCK },
  "oberflaeche/handschrift/Kachel.svelte|.karte[data-art='stapel'] .papier::after": { grund: SCHMUCK },
  'oberflaeche/handschrift/Uebersicht.svelte|.schild': { grund: BEIM_ZIEHEN },
  'oberflaeche/hilfe/Hilfe.svelte|.schmal .navigation': { element: 'navigation', aktionen: ['meldungenAusweichen', 'spalteNeben'] },
  'oberflaeche/hilfe/Hilfe.svelte|.schmal .abdunkeln': { element: 'abdunkeln', aktionen: ['hintergrundSchliesst'] },
  'oberflaeche/hilfe/Hilfe.svelte|<nav navigation': { element: 'navigation', aktionen: ['meldungenAusweichen', 'spalteNeben'] },
  'oberflaeche/hilfe/Hilfe.svelte|<nav blaettern': { grund: AM_INHALT },
  'oberflaeche/hilfe/hilfe.css|.kt-hilfe-kaesten': { grund: SCHMUCK },
  'oberflaeche/kommentare/Kommentarspalte.svelte|.kommentare.ueberlagert': { element: 'kommentare', aktionen: ['meldungenAusweichen'] },
  'oberflaeche/kommentare/Kommentarspalte.svelte|.kommentare.unten': { element: 'kommentare', aktionen: ['leisteUnten'] },
  'oberflaeche/kommentare/Kommentarspalte.svelte|<aside kommentare': { element: 'kommentare', aktionen: ['spalteNeben'] },
  'oberflaeche/leiste/Seitenbaum.svelte|.vorschau': { grund: BEIM_ZIEHEN },
  'oberflaeche/leiste/Seitenleiste.svelte|.leiste.ueberlagert': { element: 'leiste', aktionen: ['meldungenAusweichen'] },
  'oberflaeche/leiste/Seitenleiste.svelte|<aside leiste': { element: 'leiste', aktionen: ['spalteNeben'] },
  'oberflaeche/leiste/Seitenleiste.svelte|.abschnitt-kopf.mit-knopf': { grund: 'haftender Kopf im Rollfeld der angemeldeten Seitenleiste' },
  'oberflaeche/leiste/Seitenleiste.svelte|.griff': { grund: 'Griff am Rand der angemeldeten Seitenleiste' },
  'oberflaeche/leiste/Seitenleiste.svelte|<nav menue': { grund: 'innerhalb der angemeldeten Seitenleiste' },
  'oberflaeche/schreibseite/FormMenue.svelte|.formmenue': { element: 'formmenue', aktionen: ['meldungenAusweichen'] },
  'oberflaeche/schreibseite/SchreibLeiste.svelte|.schwebe': { grund: OBEN },
  'oberflaeche/papier/PapierDialog.svelte|.vollseite': { element: 'vollseite', aktionen: ['meldungenAusweichen'] },
  'oberflaeche/schreibseite/Schreibseite.svelte|.auswahlmenue': { element: 'auswahlmenue', aktionen: ['meldungenAusweichen'] },
  'oberflaeche/schreibseite/Schreibseite.svelte|.anzeige': { grund: 'Hinweis oben, ohne Bedienung' },
  'oberflaeche/schreibseite/BuchFuss.svelte|.ort': { element: 'fuss', aktionen: ['leisteUnten'] },
  'oberflaeche/schreibseite/BuchFuss.svelte|.lupe': { grund: 'Zoomangabe oben, ohne Bedienung' },
  'oberflaeche/schreibseite/Schreibseite.svelte|.buchfehler': { grund: 'steht in der oberen Hälfte anstelle der Buchseite; die Meldungen belegen höchstens die untere' },
  'oberflaeche/schreibseite/BlaetterLeiste.svelte|.ort': { element: 'blaettern', aktionen: ['leisteUnten'] },
  'oberflaeche/malerei/Dock.svelte|.dock': { element: 'dock', aktionen: ['spalteNeben', 'meldungenAusweichen'] },
  'oberflaeche/malerei/Feld.svelte|.feld': { element: 'feld', aktionen: ['meldungenAusweichen'] },
  'oberflaeche/malerei/Kontext.svelte|.kontext': { element: 'kontext', aktionen: ['leisteUnten'] },
  'oberflaeche/malerei/Leiste.svelte|.leiste': { element: 'leiste', aktionen: ['leisteUnten'] },
  'oberflaeche/malerei/Leiste.svelte|.marke::before': { grund: BEIM_ZIEHEN },
  'oberflaeche/malerei/Malerei.svelte|.zurueck': { grund: OBEN },
  'oberflaeche/malerei/Malerei.svelte|.stand': { element: 'stand', aktionen: ['leisteUnten'] },
  'oberflaeche/malerei/Schnellmenue.svelte|.daneben': { grund: 'unsichtbare Fläche, ein Tipp daneben schließt das Schnellmenü' },
  'oberflaeche/malerei/Schnellmenue.svelte|.rund': { grund: 'Punkt ohne Größe am Finger oder Zeiger, um ihn stehen die Tasten nur für den Moment der Wahl' },
  'oberflaeche/malerei/Ueberlagerung.svelte|.ueber': { grund: 'Linien und Griffe auf dem Bild, lässt Zeiger sonst durch (pointer-events: none)' },
  'oberflaeche/malerei/Vorrat.svelte|.vorrat': { element: 'vorrat', aktionen: ['meldungenAusweichen'] },
  'oberflaeche/malerei/Vorrat.svelte|.gezogen': { grund: BEIM_ZIEHEN },
  'oberflaeche/seite/BreitenRegler.svelte|.regler': { grund: OBEN },
  'oberflaeche/seite/Gliederung.svelte|.gliederung.ueberlagert': { element: 'gliederung', aktionen: ['meldungenAusweichen'] },
  'oberflaeche/seite/Gliederung.svelte|<aside gliederung': { element: 'gliederung', aktionen: ['spalteNeben'] },
  'oberflaeche/seite/Schreibfeld.svelte|.kandidaten': { grund: 'innerhalb des Schreibfelds, das als Leiste unten angemeldet ist' },
  'oberflaeche/tauri/TauriBruecke.svelte|.ablegen': { grund: 'Anzeige beim Ablegen von Dateien, ohne Bedienung' },
  'oberflaeche/kopf/TabLeiste.svelte|<nav tableiste': { grund: 'im Kopf oben' },
  'oberflaeche/kopf/Breadcrumbs.svelte|<nav pfad': { grund: 'im Kopf oben' },
  'oberflaeche/kopf/Sonderkopf.svelte|<nav pfad': { grund: 'im Kopf oben' },
  'oberflaeche/uebersicht/Uebersicht.svelte|<aside regal': { grund: 'Spalte im Fluss der Übersicht, überlagert nichts' },
  'oberflaeche/uebersicht/Uebersicht.svelte|<nav reihe': { grund: 'Zeile im Fluss der Übersicht, ersetzt das Regal bei schmalem Fenster' },
  'oberflaeche/uebersicht/Uebersicht.svelte|<nav pfad': { grund: 'im eigenen Kopf der Übersicht oben' },
  'oberflaeche/uebersicht/Uebersicht.svelte|.kopfzeile': { grund: 'Spaltenköpfe kleben beim Rollen oben in der Liste, ihre Ebene gilt nur innerhalb der Liste' },
};

/** Ordner, deren Flächen nicht zur Oberfläche gehören (Prüfstand der Entwicklung). */
const AUSSER = ['pruefstand'];

function dateien(ordner: string): string[] {
  return readdirSync(ordner).flatMap((name) => {
    const pfad = join(ordner, name);
    if (statSync(pfad).isDirectory()) return AUSSER.includes(name) ? [] : dateien(pfad);
    return [pfad];
  });
}

const normal = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Regeln mit eigener Lage in einem Stylesheet (innerste Blöcke, also auch in `@media`). */
function cssFlaechen(css: string): string[] {
  const ohneKommentare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const gefunden: string[] = [];
  for (const [, selektor, rumpf] of ohneKommentare.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const lage = /position:\s*(fixed|sticky|absolute)/.exec(rumpf)?.[1];
    if (!lage || (lage === 'absolute' && !/z-index:/.test(rumpf))) continue;
    gefunden.push(normal(selektor));
  }
  return gefunden;
}

/** Alle Flächen der Oberfläche als Schlüssel wie in `FLAECHEN`. */
function bestand(): string[] {
  const schluessel: string[] = [];
  for (const pfad of dateien(QUELLE)) {
    const datei = pfad.slice(QUELLE.length + 1);
    const text = readFileSync(pfad, 'utf-8');
    if (pfad.endsWith('.css')) schluessel.push(...cssFlaechen(text).map((s) => `${datei}|${s}`));
    if (pfad.endsWith('.svelte')) {
      const stil = /<style[^>]*>([\s\S]*?)<\/style>/.exec(text)?.[1] ?? '';
      schluessel.push(...cssFlaechen(stil).map((s) => `${datei}|${s}`));
      for (const [, tag, rest] of text.matchAll(/<(aside|nav)\b([^>]*)/g)) {
        const klasse = /class="([\w-]+)/.exec(rest)?.[1] ?? '';
        schluessel.push(`${datei}|<${tag} ${klasse}`);
      }
    }
    if (pfad.endsWith('.ts') && !pfad.endsWith('.d.ts')) {
      for (const zeile of text.split('\n')) {
        if (/^\s*(\/\/|\*|\/\*)/.test(zeile)) continue;
        if (/position\s*=\s*['"](fixed|sticky)['"]|position:\s*(fixed|sticky)/.test(zeile)) schluessel.push(`${datei}|${zeile.trim()}`);
      }
    }
  }
  return schluessel;
}

/** Öffnende Tags aller Elemente mit der Klasse `klasse` (statisch im `class`-Attribut), ganz, auch über Zeilen. */
function tagsMitKlasse(quelle: string, klasse: string): string[] {
  const tags: string[] = [];
  const muster = new RegExp(`class="[^"]*\\b${klasse}\\b[^"]*"`, 'g');
  for (const treffer of quelle.matchAll(muster)) {
    const anfang = quelle.lastIndexOf('<', treffer.index);
    let tiefe = 0;
    let ende = anfang;
    for (; ende < quelle.length; ende++) {
      const z = quelle[ende];
      if (z === '{') tiefe++;
      else if (z === '}') tiefe--;
      else if (z === '>' && tiefe === 0) break;
    }
    tags.push(quelle.slice(anfang, ende + 1));
  }
  return tags;
}

describe('Bestand der Flächen über und neben der Seite', () => {
  const gefunden = bestand();

  it('jede Fläche steht in der Liste: neue Flächen müssen sich anmelden oder begründen, warum nicht', () => {
    const fehlend = gefunden.filter((s) => !(s in FLAECHEN));
    expect(fehlend).toEqual([]);
  });

  it('jeder Eintrag der Liste gibt es noch', () => {
    const veraltet = Object.keys(FLAECHEN).filter((s) => !gefunden.includes(s));
    expect(veraltet).toEqual([]);
  });

  it('angemeldete Flächen tragen ihre Anmeldung am Element bzw. in ihrem Skript', () => {
    const ohne: string[] = [];
    for (const [schluessel, eintrag] of Object.entries(FLAECHEN)) {
      const datei = schluessel.split('|')[0];
      if ('element' in eintrag) {
        const tags = tagsMitKlasse(readFileSync(join(QUELLE, datei), 'utf-8'), eintrag.element);
        if (tags.length === 0) ohne.push(`${schluessel}: kein Element mit der Klasse ${eintrag.element}`);
        for (const aktion of eintrag.aktionen) {
          if (tags.some((tag) => !tag.includes(`use:${aktion}`))) ohne.push(`${schluessel}: use:${aktion} fehlt`);
        }
      } else if ('datei' in eintrag) {
        if (!readFileSync(join(QUELLE, eintrag.datei), 'utf-8').includes(eintrag.nachweis)) ohne.push(`${schluessel}: ${eintrag.nachweis} fehlt`);
      } else if (!eintrag.grund.trim()) ohne.push(`${schluessel}: ohne Grund`);
    }
    expect(ohne).toEqual([]);
  });

  it('die Meldungen stehen über der Bildschirmtastatur und über Leisten am unteren Rand', () => {
    const quelle = readFileSync(join(QUELLE, 'oberflaeche/Meldungen.svelte'), 'utf-8');
    const regel = /\.meldungen \{[^}]*\}/.exec(quelle)?.[0] ?? '';
    const unten = /bottom:\s*([^;]+);/.exec(regel)?.[1] ?? '';
    expect(unten).toContain('var(--kt-tastatur');
    expect(unten).toContain('var(--kt-meldungen-abstand');
  });
});
