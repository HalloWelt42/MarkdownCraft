/**
 * Erinnerungen des Notizkalenders, solange MarkdownCraft offen ist: Im Takt prüft der Dienst die Kalender des
 * offenen Bereichs (`kalender/erinnern.ts`) und meldet Fälliges mit "Öffnen", auf Wunsch zusätzlich als Mitteilung des
 * Systems. Welche Vorkommen heute schon erinnert haben, merkt sich das Gerät, damit Neuladen nicht doppelt erinnert.
 */
import type { RelPfad } from '../../ablage/schnittstelle';
import { faellig, type Faellig } from '../../kalender/erinnern';
import { heute, type Tag } from '../../kalender/datum';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { ereignisse } from '../../kern/ereignisse';
import { T } from '../../texte/huelle';
import { melden } from '../zustand/meldungen.svelte';
import { kalender, kalenderOeffnen } from './kalender.svelte';

/** Prüftakt: eine Erinnerung kommt höchstens so spät. */
const TAKT_MS = 30_000;
const SCHLUESSEL = 'markdowncraft.kalender.erinnert';

function erinnertLesen(t: Tag): Set<string> {
  try {
    const roh = JSON.parse(localStorage.getItem(SCHLUESSEL) ?? 'null') as { tag?: string; kennungen?: unknown } | null;
    if (roh?.tag === t && Array.isArray(roh.kennungen)) return new Set(roh.kennungen.filter((k): k is string => typeof k === 'string'));
  } catch {
    // Unlesbar: heute gilt dann noch nichts als erinnert.
  }
  return new Set();
}

function erinnertMerken(t: Tag, kennungen: Set<string>): void {
  try {
    localStorage.setItem(SCHLUESSEL, JSON.stringify({ tag: t, kennungen: [...kennungen] }));
  } catch {
    // Voller Speicher: schlimmstenfalls erinnert ein Eintrag nach dem Neuladen noch einmal.
  }
}

function text(f: Faellig): string {
  const e = f.eintrag;
  const E = T.kalender.erinnerung;
  if (!e.von) return E.ganztag(e.text);
  return e.erinnern === 'stunde' ? E.gleich(e.text, e.von) : E.heute(e.text, e.von);
}

function mitteilen(f: Faellig, ordner: RelPfad): void {
  if (!einstellungen.kalender.mitteilung || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    const n = new Notification(T.kalender.erinnerung.titel, { body: text(f), tag: f.kennung });
    n.onclick = () => {
      window.focus();
      void kalenderOeffnen(ordner, f.tag);
    };
  } catch {
    // Manche Browser erlauben Mitteilungen nur über einen Service Worker: dann bleibt es bei der Meldung.
  }
}

let laeuft = false;

/** Einmal prüfen und Fälliges melden. */
export async function erinnernPruefen(jetzt: Date = new Date()): Promise<void> {
  if (laeuft || !arbeitsbereich.zustand.bereich) return;
  laeuft = true;
  try {
    const t = heute(jetzt);
    const schon = erinnertLesen(t);
    let neu = false;
    for (const knoten of kalender.alle()) {
      const ordner = knoten.ordner as RelPfad;
      const k = await kalender.laden(ordner);
      if (!k) continue;
      for (const f of faellig(k, jetzt, schon)) {
        schon.add(f.kennung);
        neu = true;
        melden(text(f), 'info', { titel: T.kalender.erinnerung.oeffnen, ausfuehren: () => void kalenderOeffnen(ordner, f.tag) }, { bleibt: true });
        mitteilen(f, ordner);
      }
    }
    if (neu) erinnertMerken(t, schon);
  } finally {
    laeuft = false;
  }
}

/** Fragt den Browser nach Mitteilungen; true, wenn sie erlaubt sind. Sonst eine Meldung, warum es nicht geht. */
export async function mitteilungErlaubt(): Promise<boolean> {
  if (typeof Notification === 'undefined') {
    melden(T.kalender.erinnerung.abgelehnt, 'info');
    return false;
  }
  const erlaubt = Notification.permission === 'granted' || (await Notification.requestPermission()) === 'granted';
  if (!erlaubt) melden(T.kalender.erinnerung.abgelehnt, 'info');
  return erlaubt;
}

let uhr: ReturnType<typeof setInterval> | null = null;

ereignisse.an('bereichGeoeffnet', () => {
  if (uhr === null && typeof window !== 'undefined') uhr = setInterval(() => void erinnernPruefen(), TAKT_MS);
  void erinnernPruefen();
});
