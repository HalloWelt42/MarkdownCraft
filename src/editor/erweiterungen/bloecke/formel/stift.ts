/**
 * Schreibfläche der Formel-Werkstatt: ein Streifen direkt unter dem Formelfeld in voller Breite. Was der Stift
 * dort schreibt, geht nach einer kurzen Pause oder sobald er das Feld verlässt als ein Eingabefeld an die Erkennung und
 * landet an der Stelle, die beim ersten Strich gewählt war (Platzhalter, Auswahl oder Schreibmarke). Darüber der
 * Zeichenvorrat (Ziffern, Formelzeichen), bei unsicherer Lesung die anderen Kandidaten zum Tauschen, Umwandeln und
 * Löschen. Die Logik liegt in `handschrift/schreiben/zeichenfeld.ts`, die Eingabe läuft über den Stift-Kern wie im
 * Schreibfeld der Textseite: Stift und Maus schreiben, Finger und Hand nie.
 *
 * Ein fester Streifen statt einer schwebenden Fläche am Platzhalter: Er steht immer am selben Ort, verdeckt weder
 * LaTeX noch Vorschau, wächst nicht mit der Schrift, und der gewählte Platzhalter bleibt darüber im Formelfeld markiert.
 *
 * Verlassen heißt: Der Stift oder die Maus setzt außerhalb der Fläche auf (eine aufgelegte Hand nicht), sie verlässt
 * die Fläche (nur mit Lage außerhalb, denn ein Stift ohne Schweben meldet das Verlassen gleich beim Abheben an der
 * letzten Stelle), oder es wird eine andere Stelle der Formel gewählt (das meldet die Werkstatt).
 */
import { Gesten, type Absichten } from '../../../../handschrift/eingabe/gesten';
import {
  handAufTastenAbweisen, punktAus, strichAbschliessen, strichBeginnen, zeigerAnbinden, type LaufenderStrich,
} from '../../../../handschrift/eingabe/zeiger';
import { pfadVon, strichPfad } from '../../../../handschrift/geometrie';
import { ZEICHENFELD } from '../../../../handschrift/schreiben/vorgaben';
import { ZEICHENVORRAETE, type Zeichenvorrat } from '../../../../handschrift/schreiben/zeichen';
import { Zeichenfeld, type ZeichenGrund } from '../../../../handschrift/schreiben/zeichenfeld';
import { formelDarstellen } from '../../../../integration/formel/katex';
import type { FeldStelle } from '../../../../integration/formel/werkstatt/feld';
import { lesbar } from '../../../../integration/formel/werkstatt/katalog';
import { TEXTE_WERKSTATT } from '../../../../texte/formel-werkstatt';
import type { FormelStift } from '../../../vertrag';
import { danebenGetippt } from '../../../menues/ebene';
import { element, symbol, symbolKnopf } from '../gemeinsam/dom';

const T = TEXTE_WERKSTATT.stift;
const SVG = 'http://www.w3.org/2000/svg';

export interface StiftFlaecheAngaben {
  stift: FormelStift;
  melden(text: string, art: 'info' | 'fehler'): void;
  vorrat(): Zeichenvorrat;
  vorratWaehlen(vorrat: Zeichenvorrat): void;
  /** Die gewählte Stelle im Formelfeld; null, wenn es keins gibt oder es gerade nichts annimmt. */
  ziel(): FeldStelle | null;
  /** Warum die Fläche gerade nichts einsetzen kann (Dienst weg, Formel nur im LaTeX); null, wenn sie kann. */
  grund(): string | null;
  gilt(stelle: FeldStelle): boolean;
  /** Setzt LaTeX an der Stelle ein und übernimmt es in die Werkstatt; liefert die Stelle des Eingesetzten. */
  einsetzen(stelle: FeldStelle, latex: string): FeldStelle;
}

export interface StiftFlaeche {
  readonly element: HTMLElement;
  /** Eine andere Stelle der Formel ist gewählt: Was geschrieben steht, kommt an die alte. */
  verlassen(): void;
  /** Die Formel hat sich geändert (Eingabe, LaTeX, Baustein). */
  pruefen(): void;
  /** Vor "Fertig": umwandeln, was steht; false, wenn dabei Striche stehen blieben. */
  abschliessen(): Promise<boolean>;
  /** Stehen Striche auf der Fläche, die noch nicht in der Formel sind (geschrieben, in der Erkennung oder stehen geblieben)? */
  hatStriche(): boolean;
  /** Zustand des Dienstes neu zeigen. */
  zeigen(): void;
  beenden(): void;
}

function grundText(grund: ZeichenGrund): string {
  if (grund.art === 'nicht-erkannt') return T.nichtErkannt[grund.vorrat];
  if (grund.art === 'ziel-weg') return T.zielWeg;
  if (grund.art === 'keine-stelle') return T.keineStelle;
  return grund.text;
}

function ohneFokusraub(knopf: HTMLElement): void {
  knopf.addEventListener('mousedown', (e) => e.preventDefault());
}

export function stiftFlaecheBauen(angaben: StiftFlaecheAngaben): StiftFlaeche {
  // ---------- Aufbau ----------
  const wurzel = element('div', 'kt-fw-stift');
  const leiste = element('div', 'kt-fw-stift-leiste');
  const segment = element('div', 'kt-segment', { role: 'group', 'aria-label': T.vorrat });
  const vorratKnoepfe = ZEICHENVORRAETE.map((vorrat) => {
    const knopf = element('button', '', { type: 'button', title: T.vorratHinweise[vorrat] });
    knopf.textContent = T.vorraete[vorrat];
    ohneFokusraub(knopf);
    knopf.addEventListener('click', (e) => {
      e.preventDefault();
      if (angaben.vorrat() === vorrat) return;
      angaben.vorratWaehlen(vorrat);
      zeichnen();
      feld.neuLesen();
    });
    return { vorrat, knopf };
  });
  segment.append(...vorratKnoepfe.map((v) => v.knopf));
  const lage = element('span', 'kt-fw-stift-lage kt-gedimmt kt-klein', { 'aria-live': 'polite' });
  const kandidaten = element('div', 'kt-fw-stift-kandidaten', { role: 'group', 'aria-label': T.kandidaten });
  const umwandelnKnopf = symbolKnopf('fa-solid fa-wand-magic-sparkles', T.umwandeln, () => void feld.umwandeln());
  const loeschenKnopf = symbolKnopf('fa-solid fa-eraser', T.loeschen, () => feld.leeren());
  const werkzeuge = element('div', 'kt-fw-stift-werkzeuge');
  werkzeuge.append(umwandelnKnopf, loeschenKnopf);
  leiste.append(segment, lage, kandidaten, werkzeuge);

  const { hoehe, oberlinie, grundlinie } = ZEICHENFELD.flaeche;
  const flaeche = element('div', 'kt-fw-stift-flaeche', { role: 'img', 'aria-label': T.flaeche });
  flaeche.style.height = `${hoehe}px`;
  const linie = (klasse: string, anteil: number) => {
    const l = element('div', `kt-fw-stift-linie ${klasse}`, { 'aria-hidden': 'true' });
    l.style.top = `${anteil * 100}%`;
    return l;
  };
  const hinweis = element('span', 'kt-fw-stift-hinweis kt-gedimmt', { 'aria-hidden': 'true' });
  hinweis.textContent = T.hier;
  hinweis.style.bottom = `${(1 - grundlinie) * 100}%`;
  const tinte = document.createElementNS(SVG, 'svg');
  tinte.classList.add('kt-fw-stift-tinte');
  tinte.setAttribute('aria-hidden', 'true');
  const striche = document.createElementNS(SVG, 'g');
  const livePfad = document.createElementNS(SVG, 'path');
  tinte.append(striche, livePfad);
  flaeche.append(linie('oben', oberlinie), linie('grund', grundlinie), hinweis, tinte);
  wurzel.append(leiste, flaeche);

  // ---------- Logik ----------
  const feld = new Zeichenfeld<FeldStelle>({
    erkennen: (liste, vorrat, signal) =>
      angaben.stift.erkennen({ striche: liste, vorrat, flaeche: { breite: Math.max(1, flaeche.clientWidth), hoehe } }, signal),
    ziel: () => angaben.ziel(),
    gilt: (stelle) => angaben.gilt(stelle),
    einsetzen: (stelle, latex) => angaben.einsetzen(stelle, latex),
    melden: (grund) => angaben.melden(grundText(grund), grund.art === 'fehler' ? 'fehler' : 'info'),
    geaendert: () => zeichnen(),
    vorrat: () => angaben.vorrat(),
    pauseMs: () => ZEICHENFELD.pauseMs,
    unsicherUnter: () => ZEICHENFELD.unsicherUnter,
  });

  // ---------- Zeichnen ----------
  let gezeichnet: readonly unknown[] = [];
  let kandidatenStand = '';

  function kandidatenZeichnen(): void {
    const liste = feld.eingesetzt?.kandidaten ?? [];
    const stand = liste.join('\n');
    if (stand === kandidatenStand) return;
    kandidatenStand = stand;
    if (!liste.length) {
      kandidaten.replaceChildren();
      return;
    }
    const knoepfe = liste.map((text) => {
      const hinweis = T.tauschen(lesbar(text));
      const knopf = element('button', 'kt-fw-stift-kandidat', { type: 'button', title: hinweis, 'aria-label': hinweis });
      const satz = element('span', 'kt-fw-stift-kandidat-satz', { 'aria-hidden': 'true' });
      satz.textContent = text;
      void formelDarstellen(satz, text, false).catch(() => undefined);
      knopf.append(satz);
      ohneFokusraub(knopf);
      knopf.addEventListener('click', (e) => {
        e.preventDefault();
        feld.tauschen(text);
      });
      return knopf;
    });
    kandidaten.replaceChildren(symbol('fa-solid fa-right-left kt-gedimmt'), ...knoepfe);
  }

  function lageZeigen(): void {
    const grund = angaben.grund();
    if (feld.stand === 'erkennt') {
      lage.replaceChildren(symbol('fa-solid fa-circle-notch fa-spin'), document.createTextNode(` ${T.erkennt}`));
    } else lage.textContent = grund ?? (feld.eingesetzt?.kandidaten.length ? T.unsicher : '');
  }

  function zeichnen(): void {
    const vorrat = angaben.vorrat();
    for (const v of vorratKnoepfe) {
      v.knopf.classList.toggle('aktiv', v.vorrat === vorrat);
      v.knopf.setAttribute('aria-pressed', String(v.vorrat === vorrat));
    }
    lageZeigen();
    kandidatenZeichnen();
    const leer = !feld.striche.length;
    umwandelnKnopf.disabled = leer || feld.stand === 'erkennt';
    loeschenKnopf.disabled = leer;
    hinweis.hidden = !leer || laufend !== null;
    flaeche.classList.toggle('erkennt', feld.stand === 'erkennt');
    if (gezeichnet.length !== feld.striche.length || gezeichnet.some((s, i) => s !== feld.striche[i])) {
      gezeichnet = [...feld.striche];
      striche.replaceChildren(
        ...feld.striche.map((s) => {
          const pfad = document.createElementNS(SVG, 'path');
          pfad.setAttribute('d', pfadVon(s));
          return pfad;
        }),
      );
    }
  }

  // ---------- Eingabe über den Stift-Kern ----------
  let laufend: LaufenderStrich | null = null;
  let bild = 0;

  function liveZeichnen(): void {
    if (bild) return;
    bild = requestAnimationFrame(() => {
      bild = 0;
      const l = laufend;
      livePfad.setAttribute('d', l ? strichPfad([...l.punkte, ...l.vorhersage], l.staerke, l.ohneDruck, false) : '');
    });
  }

  function liveEnde(): void {
    laufend = null;
    cancelAnimationFrame(bild);
    bild = 0;
    livePfad.setAttribute('d', '');
  }

  const absichten: Absichten = {
    strichBeginn(z) {
      feld.strichBeginnt();
      laufend = strichBeginnen(z, 'text', ZEICHENFELD.staerke);
      laufend.punkte.push(punktAus(z, bruecke.ereignis(z), laufend));
      hinweis.hidden = true;
      liveZeichnen();
    },
    strichWeiter(punkte, vorhersage) {
      const l = laufend;
      if (!l) return;
      for (const z of punkte) l.punkte.push(punktAus(z, bruecke.ereignis(z), l));
      l.vorhersage = vorhersage.map((z) => punktAus(z, bruecke.ereignis(z), l));
      liveZeichnen();
    },
    strichEnde() {
      const l = laufend;
      liveEnde();
      if (l?.punkte.length) feld.strich(strichAbschliessen(l));
      else feld.strichVerworfen();
    },
    strichVerwerfen() {
      liveEnde();
      feld.strichVerworfen();
    },
    // Rollen, Zoomen, Rückgängig und Einpassen gibt es auf der Fläche nicht.
    rueckgaengig() {},
    schweben() {},
    rollen() {},
    zoomen() {},
    ausrollen() {},
    ausrollenAnhalten() {},
    wiederholen() {},
    einpassen() {},
    gesteFertig() {},
  };
  // Auf der Fläche schreibt auch die Maus (am Rechner, auch mit Grafiktablett als Maus); Finger nie.
  const gesten = new Gesten(absichten, { lesen: false, mausZeichnet: true });
  const bruecke = zeigerAnbinden(flaeche, gesten);
  const handAb = handAufTastenAbweisen(flaeche, () => gesten.schreibt);

  const ausserhalb = (e: PointerEvent) => {
    const r = flaeche.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  const verlaesst = (e: PointerEvent) => {
    if (ausserhalb(e)) feld.verlassen();
  };
  const setztAnderswoAuf = (e: PointerEvent) => {
    if ((e.pointerType === 'pen' || e.pointerType === 'mouse') && danebenGetippt(e, wurzel)) feld.verlassen();
  };
  // Die Listener hängen hieran; `beenden` bricht ab.
  const angemeldet = new AbortController();
  flaeche.addEventListener('pointerleave', verlaesst, { signal: angemeldet.signal });
  document.addEventListener('pointerdown', setztAnderswoAuf, { capture: true, signal: angemeldet.signal });

  zeichnen();

  return {
    element: wurzel,
    verlassen: () => feld.verlassen(),
    pruefen: () => feld.pruefen(),
    async abschliessen() {
      const vorher = feld.stand;
      const fertig = await feld.abschliessen();
      // Standen die Striche schon da, gab es eben keine Meldung: sagen, warum die Werkstatt offen bleibt.
      if (!fertig && vorher === 'steht') angaben.melden(T.stehenNoch, 'info');
      return fertig;
    },
    hatStriche: () => feld.striche.length > 0,
    zeigen: zeichnen,
    beenden() {
      feld.beenden();
      liveEnde();
      bruecke.abmelden();
      handAb();
      angemeldet.abort();
      wurzel.remove();
    },
  };
}
