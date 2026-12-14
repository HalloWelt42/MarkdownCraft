/**
 * Handlungen des Notizkalenders, die über das Gerät hinausgehen: Schulferien über den Sync-Dienst holen,
 * Termine als Kalenderdatei weitergeben und den Kalender in A5 drucken (je Kalenderseite ein Blatt, Papier und
 * Handschrift, im Druckdialog auch als PDF). Dazu die Worte des Papiers aus der Textschicht.
 */
import { svgBereinigen } from '../../integration/svg/bereinigen';
import { AUSGABE } from '$ausgabe';
import type { RelPfad } from '../../ablage/schnittstelle';
import { zeitraum, jahrName } from '../../kalender/angaben';
import { bildDaten } from '../../kalender/ansicht';
import { doppelseitenAufbau, SEITE, tagesfelder, type Doppelseitenaufbau } from '../../kalender/aufbau';
import { doppelseitenSvg, type KalenderWorte } from '../../kalender/bild';
import type { Tag } from '../../kalender/datum';
import { terminAusText } from '../../kalender/schrift';
import { seitenDatei } from '../../kalender/seiten';
import { ferienEintragen, termineAlsIcs } from '../../kalender/weitergeben';
import { anbindungen, AnbindungsFehler } from '../../kern/anbindungen.svelte';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { mitFrist } from '../../kern/frist';
import type { Strich } from '../../handschrift/modell';
import { dienstStrich } from '../../handschrift/schreiben/dienst';
import { SCHREIBFELD } from '../../handschrift/schreiben/vorgaben';
import { verbinden } from '../../kern/pfade';
import { T } from '../../texte/huelle';
import { anwenden } from '../../themen/darstellung';
import { herunterladen } from '../dienste/export';
import { DRUCK_AKTIV } from '../druck/druckansicht';
import { melden, meldungSchliessen } from '../zustand/meldungen.svelte';
import { kalenderAendern, type KalenderUmgebung } from './kalender.svelte';
import type { KalenderSicht } from './sicht.svelte';

const K = T.kalender;

/** Die Worte auf dem Papier, aus der Textschicht. */
export function kalenderWorte(): KalenderWorte {
  return {
    monate: K.monate, tage: K.tage, tageKurz: K.tageKurz, woche: K.woche, feiertag: K.feiertage,
    notizen: K.papier.notizen, ziele: K.papier.ziele, gewohnheiten: K.papier.gewohnheiten, gewohnheit: K.papier.gewohnheit,
    rueckblickMonat: K.papier.rueckblickMonat, rueckblickWoche: K.papier.rueckblickWoche, tippenOeffnet: K.papier.tippenOeffnet,
    monateVonBis: K.papier.monateVonBis, monateUnterstrichen: K.papier.monateUnterstrichen, geburtstageIm: K.papier.geburtstageIm,
    feiertage: K.papier.feiertage, keine: K.papier.keine,
  };
}

// ---------- Schulferien ----------

const FERIEN_FEHLER = {
  get keineVerbindung() { return K.ferien.fehler; },
  dienstFehler: () => K.ferien.fehler,
  get unlesbar() { return K.ferien.fehler; },
};

/** Holt die Schulferien des Bundeslands für den Zeitraum des Kalenders und trägt sie ein (frühere Ferien ersetzt). */
export async function ferienHolen(ordner: RelPfad): Promise<void> {
  const k = await kalenderAendern(ordner, (k) => k);
  if (!k) return;
  if (k.land === 'bund') {
    melden(K.ferien.keinLand, 'info');
    return;
  }
  const { von, bis } = zeitraum(k);
  try {
    const zeiten = await anbindungen.schulferienHolen(k.land, von, bis, FERIEN_FEHLER);
    const passend = zeiten.filter((z) => z.bis >= von && z.von <= bis);
    const neu = await kalenderAendern(ordner, (alt) => ({ ...ferienEintragen(alt, passend, Date.now()), schulferien: true }));
    if (neu) melden(K.ferien.geholt(passend.length), 'erfolg');
  } catch (f) {
    melden(f instanceof AnbindungsFehler ? f.message : K.ferien.fehler, 'fehler');
  }
}

/**
 * Schulferien holen und Handschrift als Termin lesen gehen über Anbindungen des Sync-Dienstes. Eine Ausgabe ohne sie
 * (Basic im Browser) bietet beides nicht an und nennt es nicht; mit ihnen meldet ein Fehlschlag den Grund.
 */
export const DIENSTE_ANGEBOTEN = AUSGABE.faehigkeiten.anbindungen;

// ---------- Termine weitergeben ----------

/** Lädt die getippten Einträge als Kalenderdatei (.ics) herunter. */
export async function terminDateiSichern(u: KalenderUmgebung): Promise<void> {
  const name = K.ordnerName(jahrName(u.angaben));
  const { text, anzahl } = termineAlsIcs(u.angaben, name, u.ordner.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase(), Date.now());
  if (!anzahl) {
    melden(K.weitergeben.leer, 'info');
    return;
  }
  herunterladen(`${name}.ics`, new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  melden(K.weitergeben.fertig(anzahl), 'erfolg');
}

// ---------- Drucken ----------

/** Tinte und Formen einer Doppelseite aus ihrer Datei (nur die Gruppen, die MarkdownCraft selbst schreibt). */
async function tinteVon(datei: RelPfad): Promise<string> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich || !arbeitsbereich.knoten(datei)) return '';
  const r = await bereich.leseText(datei);
  if (!r.ok) return '';
  const dok = new DOMParser().parseFromString(r.wert.text, 'image/svg+xml');
  return tinteAus(dok);
}

/**
 * Die Gruppen `formen` und `tinte` bereinigt als SVG-Text. Bereinigt wird im SVG-Rahmen: Allein gelesen hielte die
 * Bereinigung `<g>` für HTML und würfe es weg, der Kalender käme ohne Schrift aus dem Drucker.
 */
export function tinteAus(dok: Document): string {
  const teile = [...dok.querySelectorAll('svg > g#formen, svg > g#tinte')].map((g) => g.outerHTML).join('');
  if (!teile) return '';
  const sauber = svgBereinigen(`<svg xmlns="http://www.w3.org/2000/svg">${teile}</svg>`);
  const rahmen = new DOMParser().parseFromString(sauber, 'image/svg+xml').documentElement;
  return rahmen.localName === 'svg' ? [...rahmen.children].map((k) => k.outerHTML).join('') : '';
}

let druckLaeuft = false;

/** Druckt den ganzen Kalender in A5 hochkant, je Kalenderseite ein Blatt, im hellen Schema. */
export async function kalenderDrucken(u: KalenderUmgebung): Promise<void> {
  if (druckLaeuft) return;
  druckLaeuft = true;
  melden(K.drucken.laeuft, 'info');
  const titel = K.ordnerName(jahrName(u.angaben));
  const element = document.createElement('div');
  element.className = 'kt-druckansicht kt-kalender-druck';
  anwenden({ ...einstellungen, farbschema: 'hell', dichte: 'standard' }, false, element);
  const stil = document.createElement('style');
  stil.textContent = [
    '@page { size: 148mm 210mm; margin: 0; }',
    '@media print { .kt-kalender-druck svg { display: block; width: 148mm; height: 210mm; break-after: page; } }',
  ].join('\n');
  const worte = kalenderWorte();
  const daten = bildDaten(u.angaben, worte);
  try {
    for (const d of u.seiten) {
      const aufbau = doppelseitenAufbau(d, u.angaben, titel);
      const papier = doppelseitenSvg(aufbau, daten);
      const tinte = await tinteVon(verbinden(u.ordner, seitenDatei(d.schluessel)));
      for (const x0 of [0, SEITE.breite]) {
        element.insertAdjacentHTML(
          'beforeend',
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} 0 ${SEITE.breite} ${SEITE.hoehe}" preserveAspectRatio="xMidYMid meet">${papier}${tinte}</svg>`,
        );
      }
    }
  } catch {
    druckLaeuft = false;
    melden(T.meldung.druckFehler, 'fehler');
    return;
  }
  document.head.append(stil);
  document.body.append(element);
  const titelVorher = document.title;
  document.title = titel;
  document.body.classList.add(DRUCK_AKTIV);
  const abbauen = () => {
    document.body.classList.remove(DRUCK_AKTIV);
    document.title = titelVorher;
    element.remove();
    stil.remove();
    druckLaeuft = false;
  };
  for (const art of ['afterprint', 'pointerdown', 'keydown'] as const) window.addEventListener(art, abbauen, { capture: true, once: true });
  try {
    const erg: unknown = window.print();
    if (erg instanceof Promise) await erg;
  } catch {
    abbauen();
    melden(T.meldung.druckFehler, 'fehler');
  }
}

/**
 * Handschrift zu Termin: Die gewählten Striche liest die KiZentrale; Uhrzeit und Tag (das Tagesfeld unter
 * der Mitte der Auswahl) werden zum Vorschlag, den der Eintragsdialog zur Durchsicht zeigt. Es entsteht nichts ohne ihn.
 */
export async function terminAusSchrift(sicht: KalenderSicht, striche: readonly Strich[], aufbau: Doppelseitenaufbau): Promise<void> {
  const S = T.kalender.schrift;
  if (!striche.length) return;
  if (!anbindungen.kannHandschrift()) return void melden(S.keinDienst, 'info');
  const meldung = melden(S.liest, 'info', undefined, { bleibt: true });
  try {
    const erkannt = await mitFrist(SCHREIBFELD.antwortFristMs, undefined, (signal) =>
      anbindungen.handschriftErkennen({ striche: striche.map(dienstStrich), erkenner: SCHREIBFELD.erkenner, sprachen: SCHREIBFELD.sprachen }, signal),
    );
    const vorschlag = terminAusText(erkannt.text);
    if (!vorschlag.text && !vorschlag.von) return void melden(S.nichts, 'info');
    sicht.neuerEintrag(tagUnter(striche, aufbau) ?? sicht.tag, vorschlag);
  } catch (fehler) {
    melden(fehler instanceof AnbindungsFehler ? fehler.message : S.nichts, 'fehler');
  } finally {
    meldungSchliessen(meldung);
  }
}

/** Tag des Tagesfelds unter der Mitte der Striche (Blattpixel der Doppelseite). */
function tagUnter(striche: readonly Strich[], aufbau: Doppelseitenaufbau): Tag | undefined {
  const punkte = striche.flatMap((s) => s.punkte);
  const x = (Math.min(...punkte.map((p) => p.x)) + Math.max(...punkte.map((p) => p.x))) / 2;
  const y = (Math.min(...punkte.map((p) => p.y)) + Math.max(...punkte.map((p) => p.y))) / 2;
  return tagesfelder(aufbau).find((f) => x >= f.x && x <= f.x + f.b && y >= f.y && y <= f.y + f.h)?.tag;
}
