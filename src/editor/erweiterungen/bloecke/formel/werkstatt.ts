/**
 * Formel-Werkstatt: große Überlagerung zum bequemen Bauen von Formeln. Strukturfeld (über die
 * Schnittstelle `FormelFeld`, MathLive wird erst hier geladen), gekoppelte LaTeX-Ansicht (maßgeblich, wird
 * gespeichert), Vorschau mit KaTeX wie im Dokument, Paletten nach Themen, Suche, Zuletzt und Favoriten.
 * Auf Geräten mit Fingerbedienung und in schmalen Fenstern füllt sie den Bildschirm, mit eigener Tastatur.
 * Mit dem Stift schreibt man auf einer Schreibfläche unter dem Formelfeld in die gewählte Stelle (`stift.ts`).
 *
 * Ergebnis über `fertig(latex)`; `null` heißt abgebrochen. Ob geschrieben wird, entscheidet die Knotenansicht
 * (unverändertes LaTeX wird nie geschrieben).
 */
import { tastaturSetzen } from '../../../../kern/tastaturart';
import { ZEICHENFELD } from '../../../../handschrift/schreiben/vorgaben';
import { TEXTE_WERKSTATT } from '../../../../texte/formel-werkstatt';
import { formelDarstellen, katexLaden } from '../../../../integration/formel/katex';
import type { FormelFeld, FormelFeldFabrik } from '../../../../integration/formel/werkstatt/feld';
import { THEMEN, bausteinNachId, themaNachId, type Baustein, type ThemaId } from '../../../../integration/formel/werkstatt/katalog';
import { FormelKopplung } from '../../../../integration/formel/werkstatt/kopplung';
import { kuerzelTabelle, kuerzelVor } from '../../../../integration/formel/werkstatt/kuerzel';
import { mathliveFeld } from '../../../../integration/formel/werkstatt/mathlive';
import { bausteinAlsText, naechsterPlatzhalter } from '../../../../integration/formel/werkstatt/platzhalter';
import { formelPruefen } from '../../../../integration/formel/werkstatt/pruefen';
import { bausteineSuchen } from '../../../../integration/formel/werkstatt/suche';
import { tastaturEbenen } from '../../../../integration/formel/werkstatt/tastatur';
import { WerkstattVerlauf } from '../../../../integration/formel/werkstatt/verlauf';
import type { FormelStift } from '../../../vertrag';
import { beimAbbau } from '../../../abbau';
import { ebeneOeffnen, ebenenMelden } from '../../../menues/ebene';
import { beiSichtbaremBereich, untenFreiLesen } from '../../../menues/lage';
import { element, symbol, symbolKnopf, textKnopf } from '../gemeinsam/dom';
import { stiftFlaecheBauen, type StiftFlaeche } from './stift';
import './werkstatt.css';

const T = TEXTE_WERKSTATT;

/** Lang drücken (Finger, Stift) schaltet den Favoriten einer Kachel. */
const LANG_DRUECKEN_MS = 500;
/** Ab dieser Breite (in rem) liegt die Werkstatt als Fenster über dem Dokument, darunter füllt sie den Bildschirm. */
const VOLLBILD_UNTER_REM = 48;

export interface WerkstattAngaben {
  /** Startwert (etwa die laufende Eingabe des kleinen Feldes). */
  latex: string;
  /** Text der Formel im Dokument; Abbrechen fragt nach, wenn sich etwas dagegen geändert hat. */
  original: string;
  abgesetzt: boolean;
  /**
   * Läuft genau einmal: neues LaTeX bei Fertig, null bei Abbrechen. `zurueck` = zurück ins Dokument (Fokus dort);
   * false, wenn die Werkstatt vor dem Wechsel der Seite schließt.
   */
  fertig(latex: string | null, zurueck: boolean): void;
  /** Strukturfeld; null = nur LaTeX. Vorgabe: MathLive. */
  feldFabrik?: FormelFeldFabrik | null;
  verlauf?: WerkstattVerlauf;
  /** Fingerbedienung (Vorgabe aus `pointer: coarse`): Vollbild und Bildschirmtastatur. */
  beruehrung?: boolean;
  /** Stift: Schreibfläche für die gewählte Stelle; ohne Angabe gibt es keinen. */
  stift?: FormelStift;
  /** Meldung als Toast über der Werkstatt; ohne Angabe steht sie im Kopf. */
  melden?(text: string, art: 'info' | 'fehler'): void;
  /** Signal der Knotenansicht: Bricht es ab, schließt die Werkstatt ohne `fertig`, die Eingabe verfällt. */
  signal?: AbortSignal;
}

export interface FormelWerkstatt {
  readonly element: HTMLElement;
  /** Schließt wie Abbrechen ohne Rückfrage. */
  schliessen(): void;
  /**
   * Vor dem Wechsel der Seite: Ist nichts geändert, schließt sie und liefert true. Sonst fragt sie wie beim
   * Abbrechen in ihrer Leiste nach; true nach "Verwerfen", false nach "Weiter bearbeiten" (die Seite bleibt).
   */
  verlassen(): Promise<boolean>;
  /** Schließt ohne Rückfrage und ohne Übernahme, ohne den Fokus zu holen (die Seite geht in den Papierkorb). */
  verwerfen(): void;
  /** Gibt der Werkstatt den Fokus zurück (nach "Weiter bearbeiten" vor einem Wechsel der Seite). */
  fokussieren(): void;
  /** Der laufende Stand in LaTeX, noch nicht übernommen (für das Neuladen). */
  latex(): string;
}

let offen: FormelWerkstatt | null = null;

export function werkstattOffen(): boolean {
  return offen !== null;
}

function fingerbedienung(): boolean {
  try {
    return window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

function vollbildNoetig(beruehrung: boolean): boolean {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return beruehrung || window.innerWidth < VOLLBILD_UNTER_REM * rem;
}

/** Setzt eine Formel mit KaTeX in `ziel`; bis dahin steht `ersatz` dort. */
function satz(ziel: HTMLElement, latex: string, ersatz: string): void {
  ziel.textContent = ersatz;
  void katexLaden()
    .then((katex) => katex.render(latex, ziel, { throwOnError: false, strict: false }))
    .catch(() => undefined);
}

export function formelWerkstattOeffnen(angaben: WerkstattAngaben): FormelWerkstatt {
  offen?.schliessen();
  const verlauf = angaben.verlauf ?? new WerkstattVerlauf(undefined, (id) => Boolean(bausteinNachId(id)));
  const beruehrung = angaben.beruehrung ?? fingerbedienung();
  const fabrik = angaben.feldFabrik === undefined ? mathliveFeld : angaben.feldFabrik;
  const kopplung = new FormelKopplung(angaben.original, angaben.latex);
  let feld: FormelFeld | null = null;
  let feldFehler = false;
  let ziel: 'feld' | 'latex' = 'feld';
  let thema: ThemaId = 'grundrechnung';
  let geschlossen = false;
  /** Stift gewünscht (gemerkt je Gerät); die Fläche steht, sobald Feld und Dienst es zulassen. */
  let stiftAn = Boolean(angaben.stift) && verlauf.stiftOffen;
  let stiftFlaeche: StiftFlaeche | null = null;
  let schliesstGleich = false;

  // ---------- Aufbau ----------
  const wurzel = element('div', 'kt-formel-werkstatt', { role: 'dialog', 'aria-modal': 'true', 'aria-label': T.titel });
  if (beruehrung) wurzel.classList.add('beruehrung');
  const rahmen = element('div', 'kt-fw-rahmen');

  const titel = element('span', 'kt-fw-titel');
  titel.textContent = T.titel;
  const zustand = element('span', 'kt-fw-zustand kt-gedimmt kt-klein', { 'aria-live': 'polite' });
  const abbrechenKnopf = textKnopf(T.abbrechen, () => abbrechenVersuchen());
  const fertigKnopf = textKnopf(T.fertig, () => void fertigstellen(), 'primaer');
  fertigKnopf.title = T.fertigHinweis;
  const stiftKnopf = angaben.stift ? symbolKnopf('fa-solid fa-pen', T.stift.an, () => stiftUmschalten()) : null;
  const aktionen = element('div', 'kt-fw-aktionen');
  const normaleAktionen = () => aktionen.replaceChildren(...[zustand, stiftKnopf, abbrechenKnopf, fertigKnopf].filter((k): k is HTMLElement => k !== null));
  normaleAktionen();
  const kopf = element('div', 'kt-fw-kopf');
  kopf.append(titel, aktionen);

  const suche = element('input', 'kt-eingabe kt-fw-suche', { type: 'search', placeholder: T.suche, 'aria-label': T.sucheTitel, spellcheck: 'false', autocomplete: 'off' });
  tastaturSetzen(suche, 'suche');
  const sucheZeile = element('label', 'kt-fw-suchzeile');
  sucheZeile.append(symbol('fa-solid fa-magnifying-glass kt-gedimmt'), suche);
  const leisten = element('div', 'kt-fw-leisten');

  const themenListe = element('nav', 'kt-fw-themen', { 'aria-label': T.themen });
  const feldWirt = element('div', 'kt-fw-feld', { 'aria-label': T.feld });
  const feldHinweis = element('div', 'kt-fw-feld-hinweis kt-gedimmt kt-klein');
  feldHinweis.textContent = fabrik ? T.feldLaedt : '';

  const latexFeld = element('textarea', 'kt-eingabe kt-fw-latex-eingabe', {
    placeholder: T.latexPlatzhalter, spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'aria-label': T.latex,
  });
  tastaturSetzen(latexFeld, 'kennung');
  latexFeld.value = kopplung.latex;
  const latexSchalter = symbolKnopf('fa-solid fa-chevron-down', T.latexVerbergen, () => latexUmschalten());
  const latexKopf = element('div', 'kt-fw-bereichskopf');
  const latexTitel = element('span');
  latexTitel.textContent = T.latex;
  latexKopf.append(latexTitel, latexSchalter);
  const latexBereich = element('div', 'kt-fw-latex');
  latexBereich.append(latexKopf, latexFeld);

  const vorschauKopf = element('div', 'kt-fw-bereichskopf');
  vorschauKopf.textContent = T.vorschau;
  const vorschau = element('div', `kt-fw-vorschau${angaben.abgesetzt ? ' abgesetzt' : ''}`);
  const hinweise = element('div', 'kt-fw-hinweise kt-klein', { 'aria-live': 'polite' });
  const vorschauBereich = element('div', 'kt-fw-vorschau-bereich');
  vorschauBereich.append(vorschauKopf, vorschau, hinweise);

  const arbeit = element('div', 'kt-fw-arbeit');
  arbeit.append(feldWirt, feldHinweis, latexBereich, vorschauBereich);
  const haupt = element('div', 'kt-fw-haupt');
  haupt.append(themenListe, arbeit);

  const kachelKopf = element('div', 'kt-fw-bereichskopf');
  const kachelRaster = element('div', 'kt-fw-raster');
  const kacheln = element('div', 'kt-fw-kacheln');
  kacheln.append(kachelKopf, kachelRaster);

  const tastaturBereich = element('div', 'kt-fw-tastatur');
  rahmen.append(kopf, sucheZeile, leisten, haupt, kacheln);
  wurzel.append(rahmen, tastaturBereich);

  // ---------- Zeichnen ----------
  let vorschauAuftrag = 0;
  let pruefHinweis: string | null = null;

  function hinweiseZeichnen(): void {
    const teile: HTMLElement[] = [];
    if (pruefHinweis) {
      const zeile = element('p', 'kt-fw-hinweis fehler');
      zeile.textContent = pruefHinweis;
      teile.push(zeile);
    }
    if (kopplung.angepasst) {
      const zeile = element('p', 'kt-fw-hinweis', { title: T.angepasstHinweis });
      const text = element('span');
      text.textContent = T.angepasst;
      zeile.append(text, textKnopf(T.rueckgaengig, () => {
        kopplung.rueckgaengig();
        latexFeld.value = kopplung.latex;
        nachAenderung();
        nachEingabe();
      }));
      teile.push(zeile);
    }
    hinweise.replaceChildren(...teile);
  }

  function feldZustandZeigen(): void {
    const gesperrt = Boolean(feld) && kopplung.nurLatex;
    feld?.sperren(gesperrt);
    feldWirt.classList.toggle('gesperrt', gesperrt || !feld);
    feldWirt.hidden = !feld && !fabrik;
    if (feldFehler) feldHinweis.textContent = T.ladeFehlerFeld;
    else if (gesperrt) {
      const namen = kopplung.unverstanden.filter((n) => n.startsWith('\\'));
      feldHinweis.textContent = namen.length === kopplung.unverstanden.length ? T.nurLatex(namen.join(', ')) : T.nurLatexAllgemein;
    } else if (!feld && fabrik) feldHinweis.textContent = T.feldLaedt;
    else feldHinweis.textContent = '';
    feldHinweis.hidden = !feldHinweis.textContent;
    latexAnzeigen();
    stiftZeigen();
  }

  // ---------- Stift ----------
  const melden = (text: string, art: 'info' | 'fehler') => (angaben.melden ? angaben.melden(text, art) : zustandMelden(text));

  /** Warum der Stift hier gerade nicht schreiben kann (Feld fehlt, lädt, nur LaTeX); null, wenn er kann. */
  function stiftFeldGrund(): string | null {
    if (!fabrik || feldFehler) return T.stift.ohneFeld;
    if (!feld) return T.stift.feldLaedt;
    if (kopplung.nurLatex) return T.stift.nurLatex;
    return null;
  }

  /** Warum der Stift gerade nichts einsetzen kann, zuerst wegen des Felds, dann wegen des Dienstes; null, wenn er kann. */
  function stiftGrund(): string | null {
    return stiftFeldGrund() ?? angaben.stift?.gesperrt() ?? null;
  }

  function stiftFlaecheOeffnen(stift: FormelStift): StiftFlaeche {
    return stiftFlaecheBauen({
      stift,
      melden,
      vorrat: () => verlauf.zeichenvorrat ?? ZEICHENFELD.vorrat,
      vorratWaehlen: (vorrat) => {
        verlauf.zeichenvorrat = vorrat;
      },
      ziel: () => (feld && !kopplung.nurLatex ? feld.stelle() : null),
      grund: stiftGrund,
      gilt: (stelle) => Boolean(feld) && !kopplung.nurLatex && Boolean(feld?.stelleGilt(stelle)),
      einsetzen: (stelle, latex) => {
        if (!feld) return stelle;
        const neu = feld.ersetzen(stelle, latex);
        ausFeld();
        return neu;
      },
    });
  }

  /**
   * Fläche und Knopf nach Wunsch, Feld und Dienst: Die Fläche öffnet, wenn der Stift an ist, das Feld schreiben kann und
   * der Dienst bereit ist. Eine offene Fläche bleibt stehen, solange der Stift an ist: Geht der Dienst weg oder steht die
   * Formel gerade nur im LaTeX (auch mitten im Tippen eines Befehls), behält sie ihre Striche und sagt in ihrer Leiste,
   * warum sie gerade nichts einsetzt. Solange sie steht, bleibt die Bildschirmtastatur des Felds zu.
   */
  function stiftZeigen(): void {
    const stift = angaben.stift;
    if (!stift || !stiftKnopf || geschlossen) return;
    const zeigen = stiftAn && (stiftFlaeche !== null || stiftGrund() === null);
    if (zeigen && !stiftFlaeche) {
      stiftFlaeche = stiftFlaecheOeffnen(stift);
      feldWirt.after(stiftFlaeche.element);
      feld?.tastaturZulassen(false);
      groesse?.observe(stiftFlaeche.element);
      vollbildMessen();
      stiftFlaeche.element.scrollIntoView({ block: 'nearest' });
    } else if (!zeigen && stiftFlaeche) {
      groesse?.unobserve(stiftFlaeche.element);
      stiftFlaeche.beenden();
      stiftFlaeche = null;
      feld?.tastaturZulassen(true);
      vollbildMessen();
    }
    stiftFlaeche?.zeigen();
    const grund = stiftFlaeche ? null : stiftGrund();
    stiftKnopf.classList.toggle('aktiv', Boolean(stiftFlaeche));
    stiftKnopf.classList.toggle('gesperrt', Boolean(grund));
    stiftKnopf.setAttribute('aria-pressed', String(Boolean(stiftFlaeche)));
    stiftKnopf.setAttribute('aria-disabled', String(Boolean(grund)));
    stiftKnopf.title = stiftFlaeche ? T.stift.aus : (grund ?? T.stift.an);
  }

  /** Knopf Stift: an oder aus (stehen Striche, erst nach Rückfrage); geht es gerade nicht, sagt eine Meldung warum. */
  function stiftUmschalten(): void {
    if (stiftFlaeche) {
      if (!stiftFlaeche.hatStriche()) return stiftAusschalten();
      return rueckfrage(T.stricheVerwerfenFrage, () => {
        normaleAktionen();
        stiftAusschalten();
      });
    }
    const grund = stiftGrund();
    if (grund) return melden(grund, 'info');
    stiftAn = true;
    verlauf.stiftOffen = true;
    stiftZeigen();
    feld?.fokus();
  }

  function stiftAusschalten(): void {
    stiftAn = false;
    verlauf.stiftOffen = false;
    stiftZeigen();
    feld?.fokus();
  }

  /** Eine Eingabe hat die Formel geändert: Kandidaten für eine Stelle, die nicht mehr gilt, entfallen. */
  function nachEingabe(): void {
    stiftFlaeche?.pruefen();
  }

  async function vorschauZeichnen(): Promise<void> {
    const nummer = ++vorschauAuftrag;
    const latex = kopplung.latex;
    const ziel = element('div', 'kt-fw-vorschau-satz');
    const [ergebnis, meldung] = await Promise.all([formelDarstellen(ziel, latex, angaben.abgesetzt), formelPruefen(latex, angaben.abgesetzt)]);
    if (nummer !== vorschauAuftrag || geschlossen) return;
    if (ergebnis === 'leer') ziel.textContent = T.leer;
    else if (ergebnis === 'nicht-geladen') ziel.textContent = T.ladeFehlerVorschau;
    vorschau.classList.toggle('leer', ergebnis !== 'dargestellt');
    vorschau.replaceChildren(ziel);
    pruefHinweis = meldung;
    hinweiseZeichnen();
  }

  function nachAenderung(): void {
    feldZustandZeigen();
    hinweiseZeichnen();
    void vorschauZeichnen();
  }

  function latexAnzeigen(): void {
    const offenSichtbar = verlauf.latexOffen || kopplung.nurLatex;
    latexBereich.classList.toggle('zu', !offenSichtbar);
    latexSchalter.disabled = kopplung.nurLatex;
    const text = offenSichtbar ? T.latexVerbergen : T.latexZeigen;
    latexSchalter.title = text;
    latexSchalter.setAttribute('aria-label', text);
    latexSchalter.setAttribute('aria-expanded', String(offenSichtbar));
  }

  function latexUmschalten(): void {
    verlauf.latexOffen = !verlauf.latexOffen;
    // Eine verborgene LaTeX-Ansicht nimmt keine Bausteine mehr an, sie gehen wieder ins Formelfeld.
    if (!verlauf.latexOffen && feld && !kopplung.nurLatex) {
      ziel = 'feld';
      feld.fokus();
    }
    latexAnzeigen();
  }

  function kachelBauen(b: Baustein, klasse = 'kt-fw-kachel'): HTMLButtonElement {
    const vorlage = b.thema === 'vorlagen';
    const knopf = element('button', `${klasse}${vorlage ? ' vorlage' : ''}${verlauf.istFavorit(b.id) ? ' favorit' : ''}`, {
      type: 'button', title: T.kachelTitel(b.name, b.latex, b.kuerzel), 'aria-label': b.name,
    });
    const formel = element('span', 'kt-fw-kachel-satz');
    satz(formel, b.muster, vorlage ? '' : b.name);
    knopf.append(formel);
    if (vorlage) {
      const name = element('span', 'kt-fw-kachel-name');
      name.textContent = b.name;
      knopf.append(name);
    }
    let langGedrueckt = false;
    let zeitgeber: ReturnType<typeof setTimeout> | undefined;
    knopf.addEventListener('mousedown', (e) => e.preventDefault());
    knopf.addEventListener('pointerdown', (e) => {
      langGedrueckt = false;
      if (e.pointerType === 'mouse') return;
      clearTimeout(zeitgeber);
      zeitgeber = setTimeout(() => {
        langGedrueckt = true;
        favoritUmschalten(b);
      }, LANG_DRUECKEN_MS);
    });
    const loslassen = () => clearTimeout(zeitgeber);
    knopf.addEventListener('pointerup', loslassen);
    knopf.addEventListener('pointercancel', loslassen);
    knopf.addEventListener('pointerleave', loslassen);
    knopf.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!langGedrueckt) favoritUmschalten(b);
    });
    knopf.addEventListener('click', (e) => {
      e.preventDefault();
      if (langGedrueckt) {
        langGedrueckt = false;
        return;
      }
      einsetzen(b);
    });
    return knopf;
  }

  function leistenZeichnen(): void {
    const reihen: HTMLElement[] = [];
    const reihe = (name: string, ids: readonly string[]) => {
      const bausteine = ids.map((id) => bausteinNachId(id)).filter((b): b is Baustein => Boolean(b));
      if (!bausteine.length) return;
      const zeile = element('div', 'kt-fw-leiste', { role: 'group', 'aria-label': name });
      const kopfText = element('span', 'kt-fw-leiste-name kt-gedimmt kt-klein');
      kopfText.textContent = name;
      zeile.append(kopfText, ...bausteine.map((b) => kachelBauen(b, 'kt-fw-kachel klein')));
      reihen.push(zeile);
    };
    reihe(T.zuletzt, verlauf.zuletzt);
    reihe(T.favoriten, verlauf.favoriten);
    leisten.replaceChildren(...reihen);
    leisten.hidden = reihen.length === 0;
  }

  function themenZeichnen(): void {
    themenListe.replaceChildren(
      ...THEMEN.map((t) => {
        const aktiv = t.id === thema && !suche.value.trim();
        const knopf = element('button', `kt-fw-thema${aktiv ? ' aktiv' : ''}`, { type: 'button', 'aria-pressed': String(aktiv) });
        const muster = element('span', 'kt-fw-thema-muster', { 'aria-hidden': 'true' });
        satz(muster, t.muster, '');
        const name = element('span', 'kt-fw-thema-name');
        name.textContent = t.name;
        knopf.append(muster, name);
        knopf.addEventListener('mousedown', (e) => e.preventDefault());
        knopf.addEventListener('click', () => {
          thema = t.id;
          suche.value = '';
          kachelnZeichnen();
        });
        return knopf;
      }),
    );
  }

  let treffer: Baustein[] = [];

  function kachelnZeichnen(): void {
    const anfrage = suche.value.trim();
    treffer = anfrage ? bausteineSuchen(anfrage) : [];
    const liste = anfrage ? treffer : themaNachId(thema).bausteine;
    kachelKopf.textContent = anfrage ? T.treffer : themaNachId(thema).name;
    if (anfrage && !liste.length) {
      const leer = element('p', 'kt-gedimmt kt-klein kt-fw-leer');
      leer.textContent = T.keinTreffer;
      kachelRaster.replaceChildren(leer);
    } else kachelRaster.replaceChildren(...liste.map((b) => kachelBauen(b)));
    themenZeichnen();
  }

  function zustandMelden(text: string): void {
    zustand.textContent = text;
  }

  function favoritUmschalten(b: Baustein): void {
    const an = verlauf.favoritUmschalten(b.id);
    zustandMelden(an ? T.favoritAn(b.name) : T.favoritAus(b.name));
    leistenZeichnen();
    kachelnZeichnen();
  }

  // ---------- Bearbeiten ----------
  function ausLatex(): void {
    kopplung.ausLatex(latexFeld.value);
    nachAenderung();
    nachEingabe();
  }

  function ausFeld(): void {
    const vorher = kopplung.latex;
    const latex = kopplung.ausFeld();
    if (latex !== vorher) latexFeld.value = latex;
    nachAenderung();
  }

  function textEinsetzen(text: string, von: number, bis: number, marke: number): void {
    latexFeld.focus();
    latexFeld.setRangeText(text, von, bis, 'end');
    latexFeld.setSelectionRange(von + marke, von + marke);
    ausLatex();
  }

  function einsetzen(b: Baustein): void {
    verlauf.benutzt(b.id);
    leistenZeichnen();
    if (feld && !kopplung.nurLatex && ziel === 'feld') {
      feld.einfuegen(b.latex);
      ausFeld();
      feld.fokus();
      return;
    }
    const von = latexFeld.selectionStart;
    const bis = latexFeld.selectionEnd;
    const einsatz = bausteinAlsText(b.latex, latexFeld.value.slice(von, bis));
    textEinsetzen(einsatz.text, von, bis, einsatz.marke);
  }

  /** Tab in der LaTeX-Ansicht: erst ein Kürzel vor der Marke ersetzen, sonst zum nächsten Platzhalter. */
  function latexTab(e: KeyboardEvent): void {
    const pos = latexFeld.selectionStart;
    if (!e.shiftKey && pos === latexFeld.selectionEnd) {
      const fund = kuerzelVor(latexFeld.value, pos);
      if (fund) {
        e.preventDefault();
        const einsatz = bausteinAlsText(fund.latex);
        textEinsetzen(einsatz.text, fund.von, fund.bis, einsatz.marke);
        return;
      }
    }
    const stelle = naechsterPlatzhalter(latexFeld.value, e.shiftKey ? latexFeld.selectionStart : latexFeld.selectionEnd, e.shiftKey);
    if (stelle === null) return;
    e.preventDefault();
    latexFeld.setSelectionRange(stelle, stelle);
  }

  latexFeld.addEventListener('input', ausLatex);
  latexFeld.addEventListener('focus', () => {
    ziel = 'latex';
  });
  latexFeld.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey) latexTab(e);
  });

  suche.addEventListener('input', () => kachelnZeichnen());
  suche.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && treffer.length) {
      e.preventDefault();
      einsetzen(treffer[0]);
    }
  });

  // ---------- Schließen ----------
  /**
   * `melden` = false beim Abbau des Besitzers: Es gibt niemanden mehr, der das Ergebnis übernimmt. `zurueck` = false
   * beim Wechsel der Seite: Der Fokus bleibt, wo er hingeht.
   */
  function schliessen(ergebnis: string | null, melden = true, zurueck = true): void {
    if (geschlossen) return;
    geschlossen = true;
    verlassenBeantworten(true);
    zu.abort();
    stiftAbmelden?.();
    stiftFlaeche?.beenden();
    stiftFlaeche = null;
    groesse?.disconnect();
    vollbildMessen();
    feld?.zerstoeren();
    wurzel.remove();
    if (offen === griff) offen = null;
    if (melden) angaben.fertig(ergebnis, zurueck);
  }

  /** Fertig: Was auf der Schreibfläche steht, kommt erst noch in die Formel; bleiben Striche stehen, bleibt sie offen. */
  async function fertigstellen(): Promise<void> {
    if (schliesstGleich || geschlossen) return;
    if (stiftFlaeche) {
      schliesstGleich = true;
      const fertig = await stiftFlaeche.abschliessen();
      schliesstGleich = false;
      if (!fertig) return;
    }
    schliessen(kopplung.latex);
  }

  /** Frage zum Verwerfen, wenn verloren ginge, was offen ist (geänderte Formel, Striche auf der Fläche); sonst null. */
  function verwerfenFrage(): string | null {
    const geaendert = kopplung.geaendert();
    const striche = stiftFlaeche?.hatStriche() ?? false;
    if (!geaendert && !striche) return null;
    return geaendert && striche ? T.allesVerwerfenFrage : geaendert ? T.verwerfenFrage : T.stricheVerwerfenFrage;
  }

  /** Abbrechen (auch Escape): Was verloren ginge, erst nach Rückfrage. */
  function abbrechenVersuchen(): void {
    const frage = verwerfenFrage();
    if (frage === null) return schliessen(null);
    rueckfrage(frage, () => schliessen(null));
  }

  /** Wartet ein Wechsel der Seite auf die Antwort der Rückfrage (`verlassen`), bekommt er sie hierüber. */
  let verlassenAntwort: ((verlassen: boolean) => void) | null = null;
  function verlassenBeantworten(verlassen: boolean): void {
    const antwort = verlassenAntwort;
    verlassenAntwort = null;
    antwort?.(verlassen);
  }

  /** Vor dem Wechsel der Seite: dieselbe Rückfrage wie beim Abbrechen, das Ergebnis geht an den Wechsel. */
  function verlassen(): Promise<boolean> {
    if (geschlossen) return Promise.resolve(true);
    const frage = verwerfenFrage();
    if (frage === null) {
      schliessen(null, true, false);
      return Promise.resolve(true);
    }
    rueckfrage(frage, () => schliessen(null, true, false));
    return new Promise((antwort) => (verlassenAntwort = antwort));
  }

  /**
   * Rückfrage in der Leiste oben statt ihrer Knöpfe: Verwerfen führt `verwerfen` aus, Weiter bearbeiten stellt sie
   * wieder her. Eine neue Rückfrage oder Weiter bearbeiten heißt für einen wartenden Wechsel der Seite: bleiben.
   */
  function rueckfrage(text: string, verwerfen: () => void): void {
    verlassenBeantworten(false);
    const frage = element('span', 'kt-klein');
    frage.textContent = text;
    const weiter = () => {
      verlassenBeantworten(false);
      normaleAktionen();
    };
    aktionen.replaceChildren(frage, textKnopf(T.verwerfen, verwerfen, 'gefahr'), textKnopf(T.weiter, weiter, ''));
  }

  function beiTaste(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      if (feld?.brauchtTaste(e)) return;
      e.preventDefault();
      e.stopPropagation();
      if (document.activeElement === suche && suche.value) {
        suche.value = '';
        kachelnZeichnen();
      } else abbrechenVersuchen();
    } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      e.stopPropagation();
      void fertigstellen();
    }
  }

  function lageAnpassen(): void {
    wurzel.classList.toggle('vollbild', vollbildNoetig(beruehrung));
    vollbildMessen();
  }

  /**
   * Im Vollbild (Finger, schmales Fenster, große Schrift) bleiben Formelfeld und Schreibfläche ganz sichtbar: Die
   * Arbeitsfläche ist mindestens so hoch wie beide zusammen (`--kt-fw-schreiben`), die Kacheln darunter geben Platz ab.
   * Meldungen stehen unter der Arbeitsfläche, nie auf ihr (`meldungsGrenze`); reicht der Platz nicht, rollt ihr Stapel.
   */
  function vollbildMessen(): void {
    if (geschlossen || !wurzel.classList.contains('vollbild')) {
      arbeit.style.removeProperty('--kt-fw-schreiben');
      grenzeAktualisieren();
      return;
    }
    const a = arbeit.getBoundingClientRect();
    if (stiftFlaeche) {
      const unten = stiftFlaeche.element.getBoundingClientRect().bottom - a.top + arbeit.scrollTop + parseFloat(getComputedStyle(arbeit).paddingBottom);
      arbeit.style.setProperty('--kt-fw-schreiben', `${Math.ceil(unten)}px`);
    } else arbeit.style.removeProperty('--kt-fw-schreiben');
    grenzeAktualisieren();
  }

  /**
   * Meldungen und Werkstatt: Die Werkstatt ist eine Schicht wie ein Dialog und lässt unten den Platz der
   * Meldungen frei (`--kt-meldungen-frei`, auch die Formeltastatur rückt darüber). Im Vollbild dürfen die Meldungen
   * höchstens bis unter Formelfeld und Schreibfläche reichen, gemessen an der kleinsten Höhe der Arbeitsfläche (sie
   * hängt nicht davon ab, wie viel die Meldungen nehmen); darunter rollt die Werkstatt.
   */
  function meldungsGrenze(): number {
    if (geschlossen || !wurzel.classList.contains('vollbild')) return Infinity;
    const oben = arbeit.getBoundingClientRect().top + rahmen.scrollTop;
    return Math.max(0, Math.floor(window.innerHeight - oben - parseFloat(getComputedStyle(arbeit).minHeight || '0')));
  }
  let gemeldeteGrenze = Infinity;
  function grenzeAktualisieren(): void {
    const grenze = meldungsGrenze();
    if (grenze === gemeldeteGrenze) return;
    gemeldeteGrenze = grenze;
    ebenenMelden();
  }
  function meldungsPlatzLassen(): void {
    const frei = geschlossen ? 0 : untenFreiLesen();
    if (frei > 0) wurzel.style.setProperty('--kt-meldungen-frei', `${frei}px`);
    else wurzel.style.removeProperty('--kt-meldungen-frei');
  }
  const groesse = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => vollbildMessen());
  for (const teil of [kopf, arbeit, feldWirt]) groesse?.observe(teil);

  // Tasten bleiben in der Werkstatt, der Editor darunter reagiert nicht.
  wurzel.addEventListener('keydown', (e) => e.stopPropagation());
  const zu = new AbortController();
  document.addEventListener('keydown', beiTaste, { capture: true, signal: zu.signal });
  window.addEventListener('resize', lageAnpassen, { signal: zu.signal });
  lageAnpassen();
  document.body.append(wurzel);
  beimAbbau(zu.signal, ebeneOeffnen(wurzel, { grenzeUnten: meldungsGrenze }));
  beimAbbau(zu.signal, beiSichtbaremBereich(meldungsPlatzLassen));
  meldungsPlatzLassen();
  grenzeAktualisieren();

  const griff: FormelWerkstatt = {
    element: wurzel,
    schliessen: () => schliessen(null),
    verlassen,
    verwerfen: () => schliessen(null, true, false),
    fokussieren: () => (ziel === 'feld' && feld ? feld.fokus() : latexFeld.focus()),
    latex: () => kopplung.latex,
  };
  offen = griff;
  beimAbbau(angaben.signal, () => schliessen(null, false), zu.signal);
  const stiftAbmelden = angaben.stift?.beiAenderung(() => stiftZeigen());

  leistenZeichnen();
  kachelnZeichnen();
  nachAenderung();

  if (fabrik) {
    ziel = 'feld';
    fabrik(feldWirt, {
      latex: kopplung.latex,
      abgesetzt: angaben.abgesetzt,
      kuerzel: kuerzelTabelle(),
      tastatur: beruehrung
        ? { bereich: tastaturBereich, ebenen: tastaturEbenen(), beiHoehe: (px) => wurzel.style.setProperty('--kt-fw-tastatur', `${px}px`) }
        : undefined,
    })
      .then((fertig) => {
        if (geschlossen) {
          fertig.zerstoeren();
          return;
        }
        feld = fertig;
        feld.beiEingabe(() => {
          ausFeld();
          nachEingabe();
        });
        feld.beiFokus(() => {
          ziel = 'feld';
        });
        // Eine andere Stelle gewählt: Was auf der Schreibfläche steht, kommt noch an die alte.
        feld.beiAuswahl(() => stiftFlaeche?.verlassen());
        kopplung.verbinden(feld);
        nachAenderung();
        if (document.activeElement !== latexFeld && !kopplung.nurLatex) feld.fokus();
      })
      .catch(() => {
        if (geschlossen) return;
        feldFehler = true;
        ziel = 'latex';
        nachAenderung();
      });
  } else ziel = 'latex';

  if (!fabrik) {
    latexFeld.focus();
    latexFeld.setSelectionRange(latexFeld.value.length, latexFeld.value.length);
  }
  return griff;
}
