/**
 * Karte der Linkvorschau: ruhig, eine Linie als Rand, kleine Ecken. Adressen zeigen Bild, Titel,
 * Beschreibung und Wirt aus der lokalen Ablage; Seiten im Bereich Titel, Ort und erste Zeilen. Titel und
 * Beschreibung stehen immer nur als Text im DOM, Bilder kommen nur aus der Ablage.
 *
 * Eine Dienstkarte (Eintrag eines eigenen Dienstes wie Videoarchiv) zeigt statt der Beschreibung kurze Angaben mit
 * Symbol (Dauer, Kanal, Format, Größe, Maße) und im Fuß den Dienst; im Druck steht darunter die Adresse. Fehlt ihr
 * Bild (etwa bei einem PDF oder einem Foto über der Größengrenze), steht an seiner Stelle das Symbol der Dateiart nach
 * dem Inhaltstyp, sofern der Dienst ihn nennt.
 *
 * Klick auf die Karte öffnet den Link. Rechts stehen "Aktualisieren" (nur wenn der Sync-Dienst holen kann) und
 * "Vorschau ausschalten" (nur beim Bearbeiten). Eine Dienstkarte frischt nur die Anbindung ihres Dienstes auf; ist sie
 * aus, fehlt "Aktualisieren", und die Karte bleibt, wie sie ist. Führt die Karte zu einem Bild, das ihr Dienst
 * in voller Größe liefert, macht "Als Bild einbetten" daraus ein gewöhnliches Bild der Seite.
 */
import type { EditorKontext } from '../../vertrag';
import type { DienstVorschau, SeitenVorschau } from '../../../kern/vorschau';
import { angabenTexte, dienstSymbol, type AngabeText } from '../../../kern/dienstkarten';
import { TEXTE_EDITOR_BASIS } from '../../../texte/editor-basis';
import { typSymbol } from '../medien/dateiarten';
import { element, symbol, symbolKnopf } from './dom';
import { linkOeffnen } from './links';
import type { VorschauZiel } from './linkvorschau';

const T = TEXTE_EDITOR_BASIS.vorschau;

export interface KartenAngaben {
  kontext: EditorKontext;
  ziel: VorschauZiel;
  link: { href: string; wiki: boolean; text: string };
  /** Gerade eingeschaltet: holen, wenn noch nichts abgelegt ist. */
  holen: boolean;
  ausschalten: () => void;
  /** Ersetzt die Karte durch das Bild selbst; ohne Angabe gibt es die Taste nicht. */
  alsBild?: { moeglich: () => boolean; einsetzen: (titel: string) => Promise<unknown> };
  /** Signal des Editors: Ein Angebot "Seite anlegen" an der Karte schließt mit ihm. */
  signal: AbortSignal;
}

interface Inhalt {
  titel: string;
  text: string;
  /** Kurze Angaben einer Dienstkarte; sonst leer. */
  angaben?: AngabeText[];
  /** Letzte Zeile: Wirt, Ort oder Dienst. */
  fuss: string;
  fussSymbol: string;
  bild: string | null;
  /** Symbol an der Stelle des Bilds, wenn es fehlt (Dateiart einer Dienstkarte); sonst null. */
  ersatzSymbol?: string | null;
  /** Anbindung einer Dienstkarte; sonst undefined. */
  dienst?: string;
}

function wirtVon(adresse: string): string {
  try {
    return new URL(adresse).hostname.replace(/^www\./, '');
  } catch {
    return adresse;
  }
}

function seitenInhalt(v: SeitenVorschau): Inhalt {
  const fuss = v.seitenname && v.seitenname.toLowerCase() !== v.wirt.toLowerCase() ? `${v.wirt} · ${v.seitenname}` : v.wirt;
  return { titel: v.titel || v.wirt, text: v.beschreibung, fuss, fussSymbol: 'fa-solid fa-globe', bild: v.bild };
}

function dienstInhalt(v: DienstVorschau, ersatzTitel: string): Inhalt {
  return {
    titel: v.titel || ersatzTitel,
    text: '',
    angaben: angabenTexte(v.angaben),
    fuss: v.dienst,
    fussSymbol: dienstSymbol(v.anbindung) ?? 'fa-solid fa-link',
    bild: v.bild,
    ersatzSymbol: v.angaben.inhaltstyp ? typSymbol(v.angaben.inhaltstyp) : null,
    dienst: v.anbindung,
  };
}

export function vorschauKarte(a: KartenAngaben): HTMLElement {
  const bild = element('img', 'kt-linkvorschau-bild');
  bild.alt = '';
  bild.decoding = 'async';
  // Im Abzug muss jedes Bild da sein, auch außerhalb der Sicht (die Druckansicht liegt unsichtbar neben dem Fenster).
  bild.loading = a.kontext.druck ? 'eager' : 'lazy';
  bild.hidden = true;
  const ersatz = element('span', 'kt-linkvorschau-symbol');
  ersatz.setAttribute('aria-hidden', 'true');
  ersatz.hidden = true;
  const titel = element('span', 'kt-linkvorschau-titel');
  const text = element('span', 'kt-linkvorschau-beschreibung');
  const angaben = element('span', 'kt-linkvorschau-angaben');
  const fussSymbol = element('span', 'kt-linkvorschau-fuss-symbol');
  const fussText = element('span', 'kt-linkvorschau-fuss-text');
  const fuss = element('span', 'kt-linkvorschau-fuss', fussSymbol, fussText);
  // Auf Papier lässt sich nicht klicken: Die Adresse einer Dienstkarte steht dort ausgeschrieben.
  const druckAdresse = element('span', 'kt-linkvorschau-adresse');
  const flaeche = element('div', 'kt-linkvorschau-flaeche', bild, ersatz, element('span', 'kt-linkvorschau-text', titel, text, angaben, fuss, druckAdresse));
  flaeche.setAttribute('role', 'link');
  flaeche.tabIndex = 0;

  const aktualisieren = symbolKnopf('fa-solid fa-rotate', T.aktualisieren);
  const einbetten = symbolKnopf('fa-regular fa-image', T.alsBild);
  einbetten.classList.add('kt-nur-bearbeiten');
  const aus = symbolKnopf('fa-regular fa-eye-slash', T.ausschalten);
  aus.classList.add('kt-nur-bearbeiten');
  const werkzeuge = element('div', 'kt-linkvorschau-werkzeuge kt-nebenwerkzeug kt-nicht-drucken', einbetten, aktualisieren, aus);
  const karte = element('div', 'kt-linkvorschau', flaeche, werkzeuge);
  karte.setAttribute('contenteditable', 'false');
  karte.dataset.art = a.ziel.art;
  if (a.kontext.druck) karte.dataset.druck = '';

  const adresse = a.ziel.art === 'adresse' ? a.ziel.adresse : null;
  /** Anbindung der gezeigten Dienstkarte: Nur sie holt die Karte neu, nie die Linkvorschau. */
  let dienstAnbindung: string | undefined;
  const kannHolen = () => adresse !== null && !!a.kontext.vorschauen?.kannHolen('seite', adresse, dienstAnbindung);
  const werkzeugeAuffrischen = () => {
    aktualisieren.hidden = !kannHolen();
    einbetten.hidden = !a.alsBild?.moeglich();
  };
  let laeuft = false;
  const inhaltAus = (v: SeitenVorschau | DienstVorschau): Inhalt =>
    v.art === 'dienst' ? dienstInhalt(v, a.link.text || wirtVon(v.adresse)) : seitenInhalt(v);

  const zeigen = (inhalt: Inhalt, zustand: 'fertig' | 'leer' | 'laedt' | 'fehlt') => {
    karte.dataset.zustand = zustand;
    if (zustand === 'fertig') dienstAnbindung = inhalt.dienst;
    titel.textContent = inhalt.titel;
    text.textContent = inhalt.text;
    text.hidden = !inhalt.text;
    angaben.replaceChildren(
      ...(inhalt.angaben ?? []).map((angabe) => {
        const teil = element('span', 'kt-linkvorschau-angabe', symbol(angabe.symbol), element('span', '', angabe.text));
        teil.title = angabe.titel;
        return teil;
      }),
    );
    angaben.hidden = !inhalt.angaben?.length;
    if (inhalt.dienst) karte.dataset.dienst = inhalt.dienst;
    else delete karte.dataset.dienst;
    druckAdresse.textContent = inhalt.dienst && adresse ? adresse : '';
    druckAdresse.hidden = !druckAdresse.textContent;
    fussSymbol.replaceChildren(symbol(inhalt.fussSymbol));
    fussText.textContent = inhalt.fuss;
    fuss.hidden = !inhalt.fuss;
    bild.hidden = !inhalt.bild;
    if (inhalt.bild) bild.src = inhalt.bild;
    else bild.removeAttribute('src');
    const ersatzSymbol = inhalt.bild ? null : inhalt.ersatzSymbol;
    ersatz.replaceChildren(...(ersatzSymbol ? [symbol(ersatzSymbol)] : []));
    ersatz.hidden = !ersatzSymbol;
    flaeche.title = a.link.wiki ? inhalt.titel : a.link.href;
    werkzeugeAuffrischen();
  };

  const leer = (zustand: 'leer' | 'laedt'): Inhalt => ({
    titel: zustand === 'laedt' ? T.wirdGeholt : a.link.text || wirtVon(adresse ?? a.link.href),
    text: zustand === 'laedt' ? '' : kannHolen() ? T.nochNichtGeholt : T.keineAbgelegt,
    fuss: wirtVon(adresse ?? a.link.href),
    fussSymbol: zustand === 'laedt' ? 'fa-solid fa-circle-notch fa-spin' : 'fa-solid fa-globe',
    bild: null,
  });

  const holen = async () => {
    const ablage = a.kontext.vorschauen;
    if (!adresse || !ablage || laeuft) return;
    laeuft = true;
    aktualisieren.classList.add('laeuft');
    if (karte.dataset.zustand !== 'fertig') zeigen(leer('laedt'), 'laedt');
    try {
      zeigen(inhaltAus(await ablage.holen('seite', adresse, dienstAnbindung)), 'fertig');
    } catch (fehler) {
      a.kontext.melden(fehler instanceof Error && fehler.message ? fehler.message : T.holenFehler, 'fehler');
      if (karte.dataset.zustand !== 'fertig') zeigen(leer('leer'), 'leer');
    } finally {
      laeuft = false;
      aktualisieren.classList.remove('laeuft');
    }
  };

  const laden = async () => {
    if (a.ziel.art === 'seite') {
      const daten = await a.kontext.seitenVorschau?.(a.ziel.ziel).catch(() => null);
      if (!daten) {
        zeigen({ titel: a.ziel.ziel.split('#')[0] || a.link.href, text: T.seiteFehlt, fuss: '', fussSymbol: 'fa-regular fa-file-lines', bild: null }, 'fehlt');
        return;
      }
      zeigen({ titel: daten.titel, text: daten.text, fuss: daten.ort, fussSymbol: 'fa-regular fa-file-lines', bild: daten.bild ?? null }, 'fertig');
      return;
    }
    zeigen(leer('laedt'), 'laedt');
    const daten = await a.kontext.vorschauen?.lesen('seite', adresse ?? '').catch(() => null);
    if (daten) zeigen(inhaltAus(daten), 'fertig');
    else if (a.holen && kannHolen()) await holen();
    else zeigen(leer('leer'), 'leer');
  };

  const oeffnen = () => linkOeffnen(a.kontext, a.link.href, a.link.wiki, { element: karte, signal: a.signal });
  flaeche.addEventListener('click', (e) => {
    e.preventDefault();
    oeffnen();
  });
  flaeche.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      oeffnen();
    }
  });
  aktualisieren.addEventListener('click', (e) => {
    e.preventDefault();
    void holen();
  });
  einbetten.addEventListener('click', (e) => {
    e.preventDefault();
    if (einbetten.disabled) return;
    einbetten.disabled = true;
    const zeichen = einbetten.querySelector('i');
    const ruhig = zeichen?.className ?? '';
    if (zeichen) zeichen.className = 'fa-solid fa-circle-notch fa-spin';
    void a.alsBild?.einsetzen(a.link.text === a.link.href ? (titel.textContent ?? '') : a.link.text).finally(() => {
      einbetten.disabled = false;
      if (zeichen) zeichen.className = ruhig;
    });
  });
  aus.addEventListener('click', (e) => {
    e.preventDefault();
    a.ausschalten();
  });
  // Ob der Dienst holen kann, ändert sich unabhängig vom Dokument: beim Überfahren neu fragen.
  karte.addEventListener('mouseenter', werkzeugeAuffrischen);
  karte.addEventListener('focusin', werkzeugeAuffrischen);
  void laden();
  return karte;
}
