/**
 * Notizkalender (docs/FORMAT.md, Abschnitt Notizkalender): reine Daten und Regeln ohne Ablage.
 *
 * Ein Kalender ist ein Ordner mit der Datei `kalender.json` und je Doppelseite, auf die schon geschrieben wurde, einer
 * Handschrift (`<seite>.handschrift.svg`, Name aus `seiten.ts`). Die Datei trägt den Aufbau (Jahr, Beginn, Aufbau,
 * Land, Zusätze), den Umschlag und die getippten Einträge. Einträge stehen als Objekt nach Kennung, so kommen zwei
 * Geräte Eintrag für Eintrag zusammen (`kalenderZusammenfuehren`). Unbekannte Angaben bleiben erhalten.
 */
import { neueKennung } from '../handschrift/modell';
import { angabenZusammenfuehren } from '../kern/reihen';
import { MAPPEN_FARBEN } from '../uebersicht/umschlag';
import { abstand, istTag, istUhrzeit, monatVon, plus, tageImMonat, tagAus, teile, wochentag, type Tag } from './datum';
import { istLand, type Land } from './feiertage';

export const KALENDER_FASSUNG = 1;

export const BEGINNE = ['januar', 'august'] as const;
export type Beginn = (typeof BEGINNE)[number];

/** Aufbau der Seiten: Woche auf zwei Seiten, ein Tag je Seite, Monat auf zwei Seiten, nur Jahr und Notizen. */
export const AUFBAUTEN = ['woche', 'tag', 'monat', 'jahr'] as const;
export type Aufbau = (typeof AUFBAUTEN)[number];

export const NOTIZPAPIERE = ['liniert', 'kariert', 'punkte'] as const;
export type Notizpapier = (typeof NOTIZPAPIERE)[number];

/** Notizseiten am Ende: so viele Seiten (gerade Zahl, je Doppelseite zwei). */
export const NOTIZSEITEN_HOECHSTENS = 96;

export const EINTRAG_ARTEN = ['termin', 'ganztag', 'aufgabe', 'geburtstag', 'sticker'] as const;
export type EintragArt = (typeof EINTRAG_ARTEN)[number];

export const WIEDERHOLUNGEN = ['woche', 'monat', 'jahr'] as const;
export type Wiederholung = (typeof WIEDERHOLUNGEN)[number];

export const ERINNERUNGEN = ['morgen', 'stunde'] as const;
export type Erinnerung = (typeof ERINNERUNGEN)[number];

/** Farben getippter Einträge (wie die Umschläge, auf hellem wie dunklem Papier lesbar). */
export const EINTRAG_FARBEN = ['blau', 'gruen', 'lila', 'orange', 'tuerkis', 'rot'] as const;
export type EintragFarbe = (typeof EINTRAG_FARBEN)[number];

/** Sticker: kleine Symbole für einen Tag (Kennung und Font-Awesome-Klasse). */
export const STICKER = [
  ['reise', 'fa-solid fa-plane'], ['arzt', 'fa-solid fa-stethoscope'], ['feier', 'fa-solid fa-champagne-glasses'],
  ['sport', 'fa-solid fa-person-running'], ['schule', 'fa-solid fa-graduation-cap'], ['herz', 'fa-solid fa-heart'],
  ['stern', 'fa-solid fa-star'], ['sonne', 'fa-solid fa-sun'], ['auto', 'fa-solid fa-car'], ['haus', 'fa-solid fa-house'],
] as const;
export type StickerKennung = (typeof STICKER)[number][0];

export const UMSCHLAG_FARBEN = ['nacht', 'gruen', 'rot', 'braun', 'blau', 'lila', 'tuerkis', 'grau'] as const;
export type UmschlagFarbe = (typeof UMSCHLAG_FARBEN)[number];

/**
 * Bereich, in dem Mitschrift und Mappe eines Eintrags liegen: Der Kalender ist für alle Bereiche derselbe,
 * Mitschriften und Mappen liegen in dem Bereich, aus dem man in den Kalender kam. Ohne Angabe im Bereich des Kalenders.
 */
export interface EintragOrt {
  bereich: string;
  /** Name zum Zeigen, falls der Bereich gerade nicht offen ist. */
  name: string;
}

export interface Eintrag {
  art: EintragArt;
  /** Erster Tag (bei Wiederholungen: der erste Termin). */
  tag: Tag;
  /** Letzter Tag eines ganztägigen Eintrags über mehrere Tage. */
  bis?: Tag;
  /** Uhrzeit `HH:MM` (Termin). */
  von?: string;
  ende?: string;
  text: string;
  farbe?: EintragFarbe;
  /** Aufgabe abgehakt. */
  erledigt?: boolean;
  wiederholung?: Wiederholung;
  erinnern?: Erinnerung;
  sticker?: StickerKennung;
  /** Mitschrift zu diesem Termin (Pfad im Bereich). */
  mitschrift?: string;
  /** Mappe, die zu diesem Tag gehört (Ordnerpfad im Bereich): größere Vorhaben mit ihren Notizen. */
  mappe?: string;
  /** Woher der Eintrag kam: Schulferien eingetragen, aus dem Vorjahr übernommen. */
  herkunft?: 'ferien' | 'vorjahr';
  /** Wo Mitschrift und Mappe liegen; ohne Angabe im Bereich des Kalenders. */
  ort?: EintragOrt;
  /** Zuletzt geändert (Millisekunden), zum Zusammenführen und Sortieren. */
  geaendert: number;
}

export interface KalenderAngaben {
  fassung: typeof KALENDER_FASSUNG;
  /** Jahr, in dem der Kalender beginnt. */
  jahr: number;
  beginn: Beginn;
  aufbau: Aufbau;
  land: Land;
  /** Zwei Seiten mit allen Monaten vorne. */
  jahresuebersicht: boolean;
  /** Monat auf zwei Seiten vor jedem Monat (beim Aufbau Monat immer). */
  monatsseiten: boolean;
  /** Seite zum Abhaken je Monat. */
  gewohnheiten: boolean;
  /** Fläche für den Wochenrückblick am Sonntag. */
  rueckblick: boolean;
  /** Schulferien des Landes als ganztägige Einträge. */
  schulferien: boolean;
  notizseiten: number;
  notizpapier: Notizpapier;
  umschlag: UmschlagFarbe;
  eintraege: Record<string, Eintrag>;
  fremd: Record<string, unknown>;
}

export type KalenderWahl = Omit<KalenderAngaben, 'fassung' | 'eintraege' | 'fremd'>;

export function kalenderVorgabe(jahr: number): KalenderWahl {
  return {
    jahr, beginn: 'januar', aufbau: 'woche', land: 'bund', jahresuebersicht: true, monatsseiten: true, gewohnheiten: false,
    rueckblick: false, schulferien: false, notizseiten: 24, notizpapier: 'liniert', umschlag: 'nacht',
  };
}

export function kalenderNeu(wahl: KalenderWahl, eintraege: Record<string, Eintrag> = {}): KalenderAngaben {
  return { fassung: KALENDER_FASSUNG, ...wahl, eintraege, fremd: {} };
}

/** Erster und letzter Tag des Kalenders. */
export function zeitraum(k: Pick<KalenderAngaben, 'jahr' | 'beginn'>): { von: Tag; bis: Tag } {
  return k.beginn === 'august'
    ? { von: tagAus(k.jahr, 8, 1), bis: tagAus(k.jahr + 1, 7, 31) }
    : { von: tagAus(k.jahr, 1, 1), bis: tagAus(k.jahr, 12, 31) };
}

/** Name des Kalenders ("2027" oder "2027/28"): Titel des Ordners hinter "Kalender". */
export function jahrName(k: Pick<KalenderAngaben, 'jahr' | 'beginn'>): string {
  return k.beginn === 'august' ? `${k.jahr}/${String((k.jahr + 1) % 100).padStart(2, '0')}` : String(k.jahr);
}

export function umschlagFarbwert(f: UmschlagFarbe): string {
  return (MAPPEN_FARBEN.find(([id]) => id === f) ?? MAPPEN_FARBEN[0])[1];
}

export function neueEintragsKennung(): string {
  return neueKennung('e');
}

// ---------- Einträge an einem Tag ----------

/** Fällt ein Eintrag (mit seiner Wiederholung) auf den Tag `t`? */
export function faelltAuf(e: Eintrag, t: Tag): boolean {
  if (t < e.tag) return false;
  if (e.art === 'ganztag' && e.bis && !e.wiederholung) return t <= e.bis;
  const w = e.art === 'geburtstag' ? 'jahr' : e.wiederholung;
  if (!w) return t === e.tag;
  const a = teile(e.tag);
  const b = teile(t);
  if (w === 'woche') return wochentag(t) === wochentag(e.tag);
  // Am 31. oder am 29. Februar: in kürzeren Monaten am letzten Tag.
  if (w === 'monat') return b.tag === Math.min(a.tag, tageImMonat(b.jahr, b.monat));
  return b.monat === a.monat && b.tag === Math.min(a.tag, tageImMonat(b.jahr, b.monat));
}

const RANG: Record<EintragArt, number> = { geburtstag: 0, ganztag: 1, termin: 2, aufgabe: 3, sticker: 4 };

/** Einträge am Tag `t` in der Reihenfolge im Tagesfeld: Geburtstage, Ganztägiges, Termine nach Zeit, Aufgaben, Sticker. */
export function eintraegeAm(k: Pick<KalenderAngaben, 'eintraege'>, t: Tag): { id: string; e: Eintrag }[] {
  return Object.entries(k.eintraege)
    .filter(([, e]) => faelltAuf(e, t))
    .map(([id, e]) => ({ id, e }))
    .sort((x, y) => RANG[x.e.art] - RANG[y.e.art] || (x.e.von ?? '').localeCompare(y.e.von ?? '') || x.e.geaendert - y.e.geaendert);
}

/** Tage im Zeitraum, an denen mindestens ein Eintrag liegt (Jahresübersicht: unterstrichen). */
export function tageMitEintraegen(k: Pick<KalenderAngaben, 'eintraege'>, von: Tag, bis: Tag): Set<Tag> {
  const aus = new Set<Tag>();
  const n = abstand(von, bis);
  for (const e of Object.values(k.eintraege)) {
    if (e.art === 'sticker') continue;
    if (!e.wiederholung && e.art !== 'geburtstag') {
      const ende = e.art === 'ganztag' && e.bis ? e.bis : e.tag;
      for (let t = e.tag; t <= ende; t = plus(t, 1)) if (t >= von && t <= bis) aus.add(t);
      continue;
    }
    for (let i = 0; i <= n; i++) {
      const t = plus(von, i);
      if (faelltAuf(e, t)) aus.add(t);
    }
  }
  return aus;
}

/** Monate (`JJJJ-MM`) des Kalenders in ihrer Reihenfolge. */
export function monateVon(k: Pick<KalenderAngaben, 'jahr' | 'beginn'>): string[] {
  const { von } = zeitraum(k);
  const aus: string[] = [];
  let t = von;
  for (let i = 0; i < 12; i++) {
    aus.push(monatVon(t));
    const { jahr, monat } = teile(t);
    t = monat === 12 ? tagAus(jahr + 1, 1, 1) : tagAus(jahr, monat + 1, 1);
  }
  return aus;
}

// ---------- Lesen und Schreiben ----------

const BEKANNT = new Set([
  'fassung', 'jahr', 'beginn', 'aufbau', 'land', 'jahresuebersicht', 'monatsseiten', 'gewohnheiten', 'rueckblick',
  'schulferien', 'notizseiten', 'notizpapier', 'umschlag', 'eintraege',
]);

function aus<T extends string>(liste: readonly T[], w: unknown, vorgabe: T): T {
  return (liste as readonly unknown[]).includes(w) ? (w as T) : vorgabe;
}

function schalter(w: unknown, vorgabe: boolean): boolean {
  return typeof w === 'boolean' ? w : vorgabe;
}

function text(w: unknown, laenge: number): string {
  return typeof w === 'string' ? w.trim().slice(0, laenge) : '';
}

/** Ein Eintrag aus der Datei; unbrauchbare (kein Tag, keine Art) fallen weg, unbekannte Werte werden zur Vorgabe. */
export function eintragLesen(w: unknown): Eintrag | null {
  if (!w || typeof w !== 'object' || Array.isArray(w)) return null;
  const g = w as Record<string, unknown>;
  if (!istTag(g.tag) || !(EINTRAG_ARTEN as readonly unknown[]).includes(g.art)) return null;
  const e: Eintrag = { art: g.art as EintragArt, tag: g.tag, text: text(g.text, 200), geaendert: typeof g.geaendert === 'number' && Number.isFinite(g.geaendert) ? g.geaendert : 0 };
  if (istTag(g.bis) && g.bis > e.tag) e.bis = g.bis;
  if (istUhrzeit(g.von)) e.von = g.von;
  if (istUhrzeit(g.ende) && e.von && g.ende > e.von) e.ende = g.ende;
  if ((EINTRAG_FARBEN as readonly unknown[]).includes(g.farbe)) e.farbe = g.farbe as EintragFarbe;
  if (g.erledigt === true) e.erledigt = true;
  if ((WIEDERHOLUNGEN as readonly unknown[]).includes(g.wiederholung)) e.wiederholung = g.wiederholung as Wiederholung;
  if ((ERINNERUNGEN as readonly unknown[]).includes(g.erinnern)) e.erinnern = g.erinnern as Erinnerung;
  if (STICKER.some(([id]) => id === g.sticker)) e.sticker = g.sticker as StickerKennung;
  if (typeof g.mitschrift === 'string' && g.mitschrift.trim()) e.mitschrift = g.mitschrift.trim();
  if (typeof g.mappe === 'string' && g.mappe.trim()) e.mappe = g.mappe.trim();
  if (g.herkunft === 'ferien' || g.herkunft === 'vorjahr') e.herkunft = g.herkunft;
  const o = g.ort as Record<string, unknown> | undefined;
  if ((e.mitschrift || e.mappe) && o && typeof o === 'object' && typeof o.bereich === 'string' && o.bereich.trim()) {
    e.ort = { bereich: o.bereich.trim(), name: text(o.name, 200) };
  }
  if (e.art === 'sticker' && !e.sticker) return null;
  return e;
}

export type KalenderLesen = { ok: true; kalender: KalenderAngaben } | { ok: false };

/** Liest `kalender.json`; fehlende oder unbekannte Werte werden zur Vorgabe. Ohne gültiges Jahr ist es kein Kalender. */
export function kalenderLesen(roh: string): KalenderLesen {
  let g: Record<string, unknown>;
  try {
    const j: unknown = JSON.parse(roh);
    if (!j || typeof j !== 'object' || Array.isArray(j)) return { ok: false };
    g = j as Record<string, unknown>;
  } catch {
    return { ok: false };
  }
  const jahr = g.jahr;
  if (typeof jahr !== 'number' || !Number.isInteger(jahr) || jahr < 1900 || jahr > 9999) return { ok: false };
  const v = kalenderVorgabe(jahr);
  const eintraege: Record<string, Eintrag> = {};
  if (g.eintraege && typeof g.eintraege === 'object' && !Array.isArray(g.eintraege)) {
    for (const [id, w] of Object.entries(g.eintraege as Record<string, unknown>)) {
      const e = eintragLesen(w);
      if (e) eintraege[id] = e;
    }
  }
  const notiz = typeof g.notizseiten === 'number' && Number.isFinite(g.notizseiten) ? Math.round(g.notizseiten / 2) * 2 : v.notizseiten;
  const fremd: Record<string, unknown> = {};
  for (const [s, w] of Object.entries(g)) if (!BEKANNT.has(s)) fremd[s] = w;
  return {
    ok: true,
    kalender: {
      fassung: KALENDER_FASSUNG,
      jahr,
      beginn: aus(BEGINNE, g.beginn, v.beginn),
      aufbau: aus(AUFBAUTEN, g.aufbau, v.aufbau),
      land: istLand(g.land) ? g.land : v.land,
      jahresuebersicht: schalter(g.jahresuebersicht, v.jahresuebersicht),
      monatsseiten: schalter(g.monatsseiten, v.monatsseiten),
      gewohnheiten: schalter(g.gewohnheiten, v.gewohnheiten),
      rueckblick: schalter(g.rueckblick, v.rueckblick),
      schulferien: schalter(g.schulferien, v.schulferien),
      notizseiten: Math.max(0, Math.min(NOTIZSEITEN_HOECHSTENS, notiz)),
      notizpapier: aus(NOTIZPAPIERE, g.notizpapier, v.notizpapier),
      umschlag: aus(UMSCHLAG_FARBEN, g.umschlag, v.umschlag),
      eintraege,
      fremd,
    },
  };
}

export function kalenderSchreiben(k: KalenderAngaben): string {
  const { fassung, jahr, beginn, aufbau, land, jahresuebersicht, monatsseiten, gewohnheiten, rueckblick, schulferien, notizseiten, notizpapier, umschlag } = k;
  const eintraege: Record<string, Eintrag> = {};
  for (const id of Object.keys(k.eintraege).sort((a, b) => k.eintraege[a].tag.localeCompare(k.eintraege[b].tag) || a.localeCompare(b))) {
    eintraege[id] = k.eintraege[id];
  }
  return `${JSON.stringify({ ...k.fremd, fassung, jahr, beginn, aufbau, land, jahresuebersicht, monatsseiten, gewohnheiten, rueckblick, schulferien, notizseiten, notizpapier, umschlag, eintraege }, null, 2)}\n`;
}

/** Zwei Stände derselben Datei: Angabe für Angabe, Einträge Kennung für Kennung (`kern/reihen.ts`). */
export function kalenderZusammenfuehren(basis: string, eigen: string, fremd: string): string | null {
  return angabenZusammenfuehren(basis, eigen, fremd, ['eintraege']);
}

// ---------- Fortsetzen ----------

/**
 * Aufbau des Kalenders im Folgejahr ("Kalender fortsetzen"): dieselben Einstellungen, dazu Geburtstage und
 * jährlich wiederkehrende Einträge (mit dem Tag im neuen Jahr). Schulferien kommen neu dazu, nie aus dem Vorjahr.
 */
export function folgejahr(k: KalenderAngaben, jetzt: number): KalenderAngaben {
  const jahr = k.jahr + 1;
  const { von } = zeitraum({ jahr, beginn: k.beginn });
  const eintraege: Record<string, Eintrag> = {};
  for (const e of Object.values(k.eintraege)) {
    if (e.herkunft === 'ferien' || (e.art !== 'geburtstag' && e.wiederholung !== 'jahr')) continue;
    const { monat, tag } = teile(e.tag);
    // Der erste Termin im neuen Zeitraum (beim Schuljahr kann das noch im alten Kalenderjahr liegen).
    let erster = tagAus(teile(von).jahr, monat, Math.min(tag, tageImMonat(teile(von).jahr, monat)));
    if (erster < von) erster = tagAus(teile(von).jahr + 1, monat, Math.min(tag, tageImMonat(teile(von).jahr + 1, monat)));
    const neu: Eintrag = { ...e, tag: erster, herkunft: 'vorjahr', geaendert: jetzt };
    delete neu.bis;
    delete neu.mitschrift;
    delete neu.mappe;
    delete neu.ort;
    eintraege[neueEintragsKennung()] = neu;
  }
  return { ...k, jahr, eintraege, fremd: { ...k.fremd } };
}

/** Ab wann der Kalender des Folgejahrs von selbst entsteht: drei Monate vor dem Ende (Nutzer, 14.12.2026). */
export function fortsetzenAb(k: Pick<KalenderAngaben, 'jahr' | 'beginn'>): Tag {
  const { monat, jahr } = teile(zeitraum(k).bis);
  return tagAus(monat > 2 ? jahr : jahr - 1, ((monat + 9) % 12) + 1, 1);
}
