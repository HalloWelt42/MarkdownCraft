/**
 * Baut den EditorKontext aus Arbeitsbereich, offenem Dokument und Einstellungen. Der Editor kennt die
 * Ablage nicht: Anhänge laufen über den Dokument-Kern (der auch Entwürfe ohne Ort kennt), Links und
 * Seitensuche über den Arbeitsbereich. Fehler erscheinen als verständliche Meldung.
 */
import type { Ergebnis, RelPfad } from '../ablage/schnittstelle';
import type { DienstkartenAnbindung, EditorKontext, LinkOeffnen, SeitenTreffer } from '../editor/vertrag';
import { arbeitsbereich } from '../kern/arbeitsbereich.svelte';
import { dokumente } from '../kern/dokument.svelte';
import { anbindungen } from '../kern/anbindungen.svelte';
import { einstellungen } from '../kern/einstellungen.svelte';
import { istExtern, pfadKodieren, wikiAufloesen, zielAufloesen } from '../kern/links';
import { klappSpeicherFuer } from '../kern/klappzustand';
import { seitenOrt } from './dienste/seitenzustand';
import { externOeffnen } from './dienste/extern';
import { dateiName, istHandschrift, relativerPfad } from '../kern/pfade';
import { istHeftKnoten, istStapelKnoten, stapelImOrdner } from '../kern/handschrift';
import { blattLesen } from '../handschrift/format/svg';
import { notizBild } from '../handschrift/vorschau';
import { malfarben } from '../handschrift/zeichnen/farben';
import { schemaNach } from '../themen/schemata';
import { hefte } from './handschrift/hefte.svelte';
import { T } from '../texte/huelle';
import { flach } from './logik/baum';
import { fehlerText } from './logik/fehler';
import { handschriftAusDatei, HANDSCHRIFT_ENDUNG, SONDER } from './logik/adresse';
import { vorschauText } from './logik/text';
import { anzeige, beiSchemaWechsel } from './zustand/anzeige.svelte';
import { melden } from './zustand/meldungen.svelte';
import { dienstkarteWaehlen, textstellenWaehlen } from './zustand/dialoge.svelte';
import { abschnittZeigen, begriffAnlegen, begriffZeigen, elternVon, handschriftOeffnen, tonnotizenOeffnen, knotenOeffnen, linkZielOeffnen, seiteOeffnen } from './dienste/aktionen';
import { mappeAnzeige, weiterleitungsZiel, zielArt } from './logik/begriffe';
import { gleicherBegriff } from '../kern/begriffe/tabelle';
import type { BegriffVorschau } from '../editor/vertrag';
import type { BegriffKennung } from '../kern/vertrag';
import { begriffeDienst, zielAufloesen as wikiZielAufloesen } from './dienste/begriffe.svelte';
import { abschnitteSofort, seitenText } from './dienste/seitentexte';
import { mitgelieferteZeichnung } from './tauri/zeichnung';
import { vorschauAblage } from './dienste/vorschauen';
import { handschriftAnbindung } from './dienste/handschrift-block';
import { tonnotizAnbindung } from './tonnotizen/editor';
import { tonnotizKennung } from '../tonnotizen/modell';
import { formelStift } from './dienste/formel-stift.svelte';
import { netzbildAnbindung } from './dienste/netzbild.svelte';
import { dienstbildAnbindung } from './dienste/dienstbild';
import { SPRACHDIENSTE_MOEGLICH, sprachAnbindung } from './dienste/sprachdienst.svelte';
import { istTelefon } from './schreibseite/geraet';
import { AUSGABE } from '$ausgabe';
import { inNeuemTab, tabsAn } from './dienste/tabs.svelte';
import { kommentarAnbindung } from './kommentare/kommentare.svelte';

/** Abbruch eines Anhangs; die verständliche Meldung ist schon gezeigt. */
class AnhangFehler extends Error {
  constructor() {
    super(T.fehler.vorgaenge.anhang);
  }
}

function seitenPfad(): RelPfad | undefined {
  return dokumente.zustand.aktuell?.pfad;
}

function pruefen<W>(erg: Ergebnis<W>): W {
  if (erg.ok) return erg.wert;
  melden(fehlerText(erg.fehler, 'anhang'), 'fehler');
  throw new AnhangFehler();
}

function seitenPfade(): RelPfad[] {
  return flach(arbeitsbereich.zustand.baum)
    .map((x) => x.knoten.datei)
    .filter((p): p is RelPfad => !!p);
}

function entschluesselt(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function linkOeffnen(href: string, optionen: LinkOeffnen = {}): void {
  // Ein neuer Tab gilt nur für Seiten; alles andere öffnet wie sonst.
  const seiteZeigen = (pfad: RelPfad, anker?: string) => (optionen.neuerTab ? inNeuemTab(pfad, anker) : seiteOeffnen(pfad, anker));
  if (href.startsWith('#')) return abschnittZeigen(entschluesselt(href.slice(1)));
  if (href.startsWith(`${SONDER.handschrift}/`)) {
    linkZielOeffnen(wikiZielAufloesen(entschluesselt(href), seitenPfad()), seiteZeigen);
    return;
  }
  const tonnotiz = tonnotizKennung(href);
  if (tonnotiz) return void tonnotizenOeffnen({ id: tonnotiz });
  if (istExtern(href)) return void externOeffnen(href);
  const seite = seitenPfad() ?? '';
  const direkt = zielAufloesen(seite, href);
  const vorhanden = direkt ? arbeitsbereich.knoten(direkt.pfad) : undefined;
  // Eine Handschrift-Notiz ist eine Seite, gleich wo sie liegt: Sie öffnet auf der Schreibseite.
  // Stapel und Hefte sind Ordner ohne eigene Seite: Sie öffnen als solche, ein Heft mit dem Anker als Seitenzahl.
  const ordnerHandschrift = !!vorhanden && (istStapelKnoten(vorhanden) || istHeftKnoten(vorhanden));
  if (direkt && vorhanden) return void (vorhanden.art === 'seite' && !ordnerHandschrift ? seiteZeigen(direkt.pfad, direkt.anker) : knotenOeffnen(vorhanden, direkt.anker));
  // Handschrift, die es nicht gibt: Die Ansicht Handschrift nennt das.
  if (direkt && istHandschrift(direkt.pfad)) return void handschriftOeffnen(handschriftAusDatei(direkt.pfad));
  // Kein Pfad im Bereich: als Wiki-Ziel nach FORMAT.md (Begriffe, Titel, Pfad), zuletzt nach Dateiname.
  const text = entschluesselt(href);
  if (linkZielOeffnen(wikiZielAufloesen(text, seitenPfad()), seiteZeigen)) return;
  const ziel = wikiAufloesen(text, seitenPfade());
  if (ziel && arbeitsbereich.knoten(ziel.pfad)) void seiteZeigen(ziel.pfad, ziel.anker);
  else melden(T.meldung.linkFehlt(entschluesselt(href.split('#')[0])), 'fehler');
}

/** Angaben zu einem Begriff für die Karte eines Links, der über ihn auflöst (Entwurf Begriffe 01). */
function begriffVorschau(k: BegriffKennung): BegriffVorschau | null {
  const b = begriffeDienst.liste().find((x) => gleicherBegriff(x, k));
  if (!b) return null;
  const mappe = b.mappe ? mappeAnzeige(b.mappe, (pfad) => arbeitsbereich.knoten(pfad)?.titel) : '';
  const ziel = zielArt(b.ziel) === 'weiterleitung' ? T.begriffe.zielWeiterleitung(weiterleitungsZiel(b.ziel)) : b.ziel;
  return {
    name: b.name,
    herkunft: mappe ? T.begriffe.herkunftMappe(mappe) : T.begriffe.herkunftBereich,
    inMappe: !!mappe,
    beschreibung: b.beschreibung,
    ziel,
    kennung: { name: b.name, mappe: b.mappe },
  };
}

async function seitenVorschau(ziel: string): Promise<{ titel: string; ort: string; text: string; bild?: string } | null> {
  const z = wikiZielAufloesen(ziel, seitenPfad());
  // Eine Handschrift-Notiz löst wie eine Seite auf (Titel, Pfad); ihre Vorschau ist das Bild, nie der SVG-Text.
  if (z.art === 'seite' && istHandschrift(z.pfad)) {
    return handschriftVorschau(z.pfad, arbeitsbereich.knoten(z.pfad)?.titel, ortVon(z.pfad));
  }
  if (z.art === 'seite') {
    const knoten = arbeitsbereich.knoten(z.pfad);
    const text = await seitenText(z.pfad);
    return {
      titel: knoten?.titel ?? dateiName(z.pfad),
      ort: arbeitsbereich.eltern(z.pfad).map((k) => k.titel).join(' / '),
      text: vorschauText(text ?? '', z.anker),
    };
  }
  if (z.art === 'handschrift') {
    const knoten = arbeitsbereich.knoten(z.pfad);
    // Stapel: das oberste Blatt, Ort mit der Zahl der Blätter.
    const stapel = knoten && istStapelKnoten(knoten) ? stapelImOrdner(arbeitsbereich.zustand.baum, z.pfad) : undefined;
    if (stapel) {
      const oben = stapel.blaetter[0];
      const ort = `${T.handschrift.titel} · ${T.handschrift.stapel} · ${T.handschrift.anzahl(stapel.blaetter.length)}`;
      return oben ? handschriftVorschau(oben.datei, stapel.titel, ort) : { titel: stapel.titel, ort, text: T.handschrift.stapelLeer };
    }
    // Heft: das Bild der genannten Seite (ohne Angabe die erste), Titel mit der Seitenzahl.
    if (!istHeftKnoten(knoten) || !knoten) return handschriftVorschau(z.pfad, knoten?.titel, ortVon(z.pfad));
    const datei = await hefte.seitenDatei(z.pfad, z.seite);
    if (!datei) return null;
    const nummer = (hefte.umgebung(datei)?.index ?? 0) + 1;
    return handschriftVorschau(datei, T.handschrift.heftSeite(knoten.titel, nummer), ortVon(datei));
  }
  return null;
}

/** Ort zur Anzeige: die Titel der Eltern ("Handschrift / Ideen"), ohne Eltern "Handschrift". */
function ortVon(pfad: RelPfad): string {
  return arbeitsbereich.eltern(pfad).map((k) => k.titel).join(' / ') || T.handschrift.titel;
}

/**
 * Vorschau einer Handschrift als Bild: die beschriebene Fläche mit Papier in den Farben des Schemas, wie auf der
 * Schreibseite (aus der Datei gezeichnet, nicht die Datei selbst, die die Farben des Schemas Hell trägt).
 */
async function handschriftVorschau(pfad: RelPfad, titel?: string, ort?: string): Promise<{ titel: string; ort: string; text: string; bild?: string } | null> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return null;
  const name = titel ?? dateiName(pfad).replace(HANDSCHRIFT_ENDUNG, '');
  const gelesen = await bereich.leseText(pfad);
  if (!gelesen.ok) return null;
  const blatt = blattLesen(gelesen.wert.text);
  if (!blatt.ok) return null;
  const werte = schemaNach(document.documentElement.dataset.schema ?? 'hell').farben;
  const bild = notizBild(blatt.blatt, {
    farben: { art: 'fest', mal: malfarben(werte), linie: werte['linie-stark'], flaeche: werte['flaeche-inhalt'] },
    papier: true,
    titel: name,
  });
  if (!bild) return { titel: name, ort: ort || T.handschrift.titel, text: T.handschriftBlock.leereNotiz };
  return { titel: name, ort: ort || T.handschrift.titel, text: '', bild: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(bild.svg)}` };
}

/** Linkvorschauen und Kartenbilder des offenen Bereichs. */
const vorschauen = vorschauAblage({
  bereich: () => arbeitsbereich.zustand.bereich,
  dienst: anbindungen,
  holenGibtEs: AUSGABE.faehigkeiten.syncDienst,
});

/**
 * Karten aus eigenen Diensten: nur, wo der Sync-Dienst den Bereich führt (dort legt er die Karte ab) und
 * solange die Anbindung des Dienstes bereit ist. Liest Svelte-Zustand, ist darum reaktiv.
 */
const dienstkarten: DienstkartenAnbindung = {
  bereit: (dienst) => arbeitsbereich.zustand.bereich?.art === 'zentral' && anbindungen.kannKarten(dienst),
  erkennen(adresse) {
    const anbindung = anbindungen.dienstkarteFuer(adresse);
    return anbindung && vorschauen.kannHolen('seite', adresse) ? { dienst: anbindung.id, name: anbindung.name } : null;
  },
  waehlen: dienstkarteWaehlen,
  bilder: dienstbildAnbindung,
};

/** Begriffe beim Schreiben erkennen (Einstellung "Links vorschlagen"). */
function begriffeErkennen(text: string): { start: number; ende: number; ziel: string }[] {
  return einstellungen.linkVorschlaege ? begriffeDienst.erkennen(text, seitenPfad()) : [];
}

export const editorKontext: EditorKontext = {
  seitenPfad,

  async anhangSpeichern(datei: File): Promise<string> {
    return pruefen(await dokumente.anhangSpeichern(datei)).verweis;
  },

  async anhangSchreiben(verweis: string, daten: Uint8Array | string): Promise<void> {
    pruefen(await dokumente.anhangSchreiben(verweis, daten));
  },

  anhangLesen: (verweis: string) => dokumente.anhangLesen(verweis),

  anzeigeUrl: (verweis: string) => dokumente.anzeigeUrl(verweis),

  seitenSuchen(anfrage: string): SeitenTreffer[] {
    return arbeitsbereich.seitenNachTitel(anfrage, 20).map((t) => ({ titel: t.titel, pfad: t.pfad, ort: t.ort }));
  },

  linkAufSeite(pfad: RelPfad, anker?: string): string {
    const seite = seitenPfad();
    const weg = seite ? relativerPfad(seite, pfad) : pfad;
    return pfadKodieren(weg) + (anker ? `#${anker}` : '');
  },

  linkOeffnen,

  neuerTabMoeglich: tabsAn,

  async seiteAnlegen(titel: string): Promise<RelPfad | null> {
    const seite = seitenPfad();
    const erg = await arbeitsbereich.seiteAnlegen(seite ? elternVon(seite) : null, titel);
    if (erg.ok) return erg.wert;
    melden(fehlerText(erg.fehler, 'anlegen'), 'fehler');
    return null;
  },

  /** Wie "Neue Seite": nur in einem Bereich mit Ordner, der schreiben kann (nicht bei einer einzeln geöffneten Datei). */
  seitenAnlegbar(): boolean {
    const bereich = arbeitsbereich.zustand.bereich;
    return !!bereich?.faehigkeiten.schreiben && !!bereich.faehigkeiten.ordner;
  },

  unterseiten(): SeitenTreffer[] {
    const seite = seitenPfad();
    const knoten = seite ? arbeitsbereich.knoten(seite) : undefined;
    if (!knoten) return [];
    return knoten.kinder
      .filter((k) => k.art === 'seite' && k.datei)
      .map((k) => ({ titel: k.titel, pfad: k.datei as RelPfad, ort: knoten.titel }));
  },

  melden(text: string, art: 'info' | 'erfolg' | 'fehler' = 'info'): void {
    melden(text, art);
  },

  dunkel: () => anzeige.dunkel,

  zeichnungQuelle: () => einstellungen.zeichnungQuelle,
  zeichnungMitgeliefert: () => mitgelieferteZeichnung(),
  svgBlockBisBytes: () => einstellungen.svgBlockBisBytes,

  linkAufloesen: (ziel: string) => wikiZielAufloesen(ziel, seitenPfad()),

  seitenVorschau,

  begriffVorschau,

  begriffZeigen: (b: BegriffKennung) => void begriffZeigen(b),

  abschnitte: abschnitteSofort,

  beiSchemaWechsel,

  begriffeErkennen,

  begriffAnlegen,

  vorschauen,

  handschrift: handschriftAnbindung,

  /** Tonnotizen aus der Vertonung; ob sie gerade erreichbar sind, sagt die Anbindung selbst. */
  tonnotizen: AUSGABE.faehigkeiten.anbindungen ? tonnotizAnbindung : undefined,

  /**
   * Stift in der Formel-Werkstatt; ein Telefon hat keinen Stift. Was eine Anbindung braucht (Stift, Bilder
   * aus dem Netz, Dienstkarten), gibt es in einer Ausgabe ohne Anbindungen nicht (src/ausgabe), auch keinen Hinweis.
   */
  get formelStift() {
    return istTelefon() || !AUSGABE.faehigkeiten.anbindungen ? undefined : formelStift;
  },

  /** Kommentare an Textstellen; ob gerade welche gehen, sagt die Anbindung selbst. */
  kommentare: kommentarAnbindung,

  /** Bilder aus dem Netz bei der Seite speichern; ob es gerade geht, sagt die Anbindung selbst. */
  netzbild: AUSGABE.faehigkeiten.anbindungen ? netzbildAnbindung : undefined,

  dienstkarten: AUSGABE.faehigkeiten.anbindungen ? dienstkarten : undefined,

  /** Textstellen aus BücherFreunde; ob sie gerade erreichbar sind, sagt die Anbindung selbst. */
  textstellen: AUSGABE.faehigkeiten.anbindungen ? { bereit: () => anbindungen.kannTextstellen(), waehlen: textstellenWaehlen } : undefined,

  /** Übersetzen und Vorlesen; ob es gerade geht, sagt die Anbindung selbst. */
  sprache: SPRACHDIENSTE_MOEGLICH ? sprachAnbindung : undefined,

  /**
   * Klappzustand der offenen Seite in diesem Browser bzw. dieser App; Entwürfe ohne Ort nur für die Sitzung.
   * Gebunden an das Dokument, nicht an den Pfad beim Öffnen: Nach Umbenennen, Verschieben und Speichern unter schreibt
   * er am jetzigen Ort weiter.
   */
  klappzustand() {
    const bereichId = arbeitsbereich.zustand.bereich?.id;
    const dokument = dokumente.zustand.aktuell;
    return dokument ? klappSpeicherFuer(() => seitenOrt(dokument, bereichId, dokument.pfad)) : null;
  },

  /** Nur vorhanden, solange die CodeSandbox bereit ist; liest Svelte-Zustand und ist darum reaktiv. */
  get codeAusfuehren() {
    return anbindungen.codeAusfuehren();
  },
};
