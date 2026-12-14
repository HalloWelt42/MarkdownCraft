/**
 * Aufbau des nativen Menüs aus dem Befehlsregister (ohne Tauri, damit prüfbar). Das Register bleibt die einzige
 * Wahrheit für Befehle, Titel und Kürzel; hier steht nur, in welchem Menü und in welcher Reihenfolge sie erscheinen.
 * Neue Befehle einer Gruppe landen ohne Zutun im Menü ihrer Gruppe.
 *
 * Kürzel: Auf dem Mac stehen sie im Menü. Die Webansicht bekommt die Taste zuerst; das Register behandelt sie und
 * verhindert die Vorgabe, dann löst das Menü nicht noch einmal aus (eine Bindung, zwei Anzeigen). Unter Windows und
 * Linux erscheinen Befehle ohne Kürzel im Menü, die Tasten bleiben allein im Register.
 *
 * "Beenden" ist ein eigener Punkt, nicht der des Systems: Der beendet unter macOS, ohne dass die App vorher abschließen
 * und sichern kann (`beenden.ts`).
 */
import type { Befehl, BefehlsGruppe, Plattform } from '../../kern/befehle';
import type { ZuletztEintrag } from '../../ablage/schnittstelle';
import { TAURI_TEXTE as T } from '../../texte/tauri';

/** Punkte, die das System selbst ausführt (Bearbeiten, Fenster, App). */
export type SystemPunkt =
  | 'Undo' | 'Redo' | 'Cut' | 'Copy' | 'Paste' | 'SelectAll'
  | 'Minimize' | 'Maximize' | 'Fullscreen' | 'CloseWindow' | 'BringAllToFront'
  | 'Hide' | 'HideOthers' | 'ShowAll' | 'Services';

export type MenuePunkt =
  /** `schalter`: Der Befehl schaltet etwas ein und aus (`Befehl.an`); das Menü zeigt dann einen Haken. */
  | { art: 'befehl'; id: string; titel: string; beschleuniger?: string; schalter?: true }
  | { art: 'system'; was: SystemPunkt; titel: string }
  | { art: 'ueber'; titel: string }
  /** Beenden über die App (Cmd+Q auf dem Mac). */
  | { art: 'beenden'; titel: string; beschleuniger?: string }
  | { art: 'zuletzt'; id: string; titel: string; seite?: string }
  | { art: 'leer'; titel: string }
  | { art: 'trenner' }
  | Untermenue;

export interface Untermenue {
  art: 'unter';
  titel: string;
  /** Fenster- bzw. Hilfemenü des Systems (macOS: Fensterliste, Suche in der Hilfe). */
  rolle?: 'fenster' | 'hilfe';
  punkte: MenuePunkt[];
}

type Baustein =
  | { befehl: string }
  | { praefix: string }
  | { rest: BefehlsGruppe }
  | { system: SystemPunkt }
  | { ueber: true }
  | { beenden: true }
  | { zuletzt: true }
  | { unter: keyof typeof T.menue; abschnitte: Baustein[][] };

type Abschnitt = Baustein[];

/** Übliche Kürzel der Systempunkte; Befehle des Registers bekommen sie nicht zusätzlich. */
const SYSTEM_KUERZEL = ['CmdOrCtrl+Z', 'CmdOrCtrl+Shift+Z', 'CmdOrCtrl+X', 'CmdOrCtrl+C', 'CmdOrCtrl+V', 'CmdOrCtrl+A', 'CmdOrCtrl+Q', 'CmdOrCtrl+H', 'CmdOrCtrl+M', 'CmdOrCtrl+W', 'CmdOrCtrl+Alt+H', 'Ctrl+CmdOrCtrl+F'];

const SYSTEM_TITEL: Record<SystemPunkt, string> = {
  Undo: T.menue.rueckgaengig, Redo: T.menue.wiederholen, Cut: T.menue.ausschneiden, Copy: T.menue.kopieren,
  Paste: T.menue.einsetzen, SelectAll: T.menue.allesAuswaehlen, Minimize: T.menue.minimieren, Maximize: T.menue.zoomen,
  Fullscreen: T.menue.vollbild, CloseWindow: T.menue.schliessen, BringAllToFront: T.menue.nachVorne,
  Hide: T.menue.ausblenden, HideOthers: T.menue.andereAusblenden, ShowAll: T.menue.alleEinblenden,
  Services: T.menue.dienste,
};

/** Kürzel von "Beenden" auf dem Mac (wie der Punkt des Systems). */
const BEENDEN_KUERZEL = 'CmdOrCtrl+Q';

const ZULETZT_HOECHSTENS = 10;

function ablage(plattform: Plattform): Abschnitt[] {
  return [
    [{ befehl: 'datei.neueSeite' }, { praefix: 'datei.neu' }],
    [{ befehl: 'datei.dateiOeffnen' }, { befehl: 'datei.ordnerOeffnen' }, { zuletzt: true }],
    [{ befehl: 'datei.speichern' }, { praefix: 'datei.speichern' }],
    [{ rest: 'datei' }],
    [{ befehl: 'datei.bereichSchliessen' }, ...(plattform === 'mac' ? [{ system: 'CloseWindow' as const }] : [])],
    ...(plattform === 'mac' ? [] : [[{ befehl: 'ansicht.einstellungen' }], [{ beenden: true as const }]]),
  ];
}

/** Einfügen nach den Gruppen des Slash-Menüs (Kennungen "einfuegen.<gruppe>.<eintrag>", editor/menues/befehle.ts). */
const EINFUEGEN: Abschnitt[] = [
  ...['bloecke', 'medien', 'diagramme', 'einbetten', 'einfuegen'].map((gruppe): Abschnitt => [{ praefix: `einfuegen.${gruppe}.` }]),
  [{ rest: 'einfuegen' }],
];

const FORMAT: Abschnitt[] = [
  [{ praefix: 'format.zeichen.' }],
  [{ befehl: 'format.link' }, { befehl: 'format.entfernen' }],
  [{ unter: 'block', abschnitte: [[{ praefix: 'format.block.' }]] }, { unter: 'ausrichtung', abschnitte: [[{ praefix: 'format.ausrichtung.' }]] }],
  [{ rest: 'format' }],
];

const BEARBEITEN: Abschnitt[] = [
  [{ system: 'Undo' }, { system: 'Redo' }],
  [{ system: 'Cut' }, { system: 'Copy' }, { system: 'Paste' }, { system: 'SelectAll' }],
  [{ befehl: 'bearbeiten.suchen' }, { befehl: 'bearbeiten.weitersuchen' }, { befehl: 'bearbeiten.zuruecksuchen' }],
  [{ rest: 'bearbeiten' }],
  [{ unter: 'einfuegen', abschnitte: EINFUEGEN }, { unter: 'format', abschnitte: FORMAT }],
];

function ansicht(plattform: Plattform): Abschnitt[] {
  return [
    [{ befehl: 'ansicht.wechseln' }, { befehl: 'ansicht.bearbeiten' }, { befehl: 'ansicht.lesen' }, { befehl: 'ansicht.quelltext' }],
    [{ befehl: 'ansicht.fokus' }, { befehl: 'ansicht.schreibmaschine' }, { befehl: 'ansicht.abschreiben' }],
    [{ befehl: 'ansicht.leiste' }, { befehl: 'ansicht.gliederung' }, { befehl: 'ansicht.kommentare' }, { befehl: 'ansicht.werkzeugleiste' }, { befehl: 'ansicht.statusleiste' }, { befehl: 'ansicht.tabs' }, { befehl: 'ansicht.volleBreite' }, { befehl: 'ansicht.breiteAngepasst' }],
    [
      {
        unter: 'darstellung',
        abschnitte: [
          [{ befehl: 'ansicht.darstellung' }],
          [
            { unter: 'farbschema', abschnitte: [[{ befehl: 'ansicht.schema.system' }], [{ praefix: 'ansicht.schema.' }]] },
            { unter: 'schrift', abschnitte: [[{ praefix: 'ansicht.schrift.' }]] },
            { unter: 'dichte', abschnitte: [[{ praefix: 'ansicht.dichte.' }]] },
            { unter: 'textbreite', abschnitte: [[{ praefix: 'ansicht.breite.' }]] },
            { unter: 'sprache', abschnitte: [[{ befehl: 'ansicht.sprache.system' }], [{ praefix: 'ansicht.sprache.' }]] },
          ],
        ],
      },
    ],
    [{ befehl: 'ansicht.schriftGroesser' }, { befehl: 'ansicht.schriftKleiner' }, { befehl: 'ansicht.schriftStandard' }],
    [{ rest: 'ansicht' }],
    ...(plattform === 'mac' ? [[{ system: 'Fullscreen' as const }]] : []),
  ];
}

const FENSTER_MAC: Abschnitt[] = [[{ system: 'Minimize' }, { system: 'Maximize' }], [{ system: 'BringAllToFront' }]];
const FENSTER_ANDERE: Abschnitt[] = [[{ system: 'Minimize' }, { system: 'Maximize' }, { system: 'Fullscreen' }], [{ system: 'CloseWindow' }]];

const APP_MAC: Abschnitt[] = [
  [{ ueber: true }],
  [{ befehl: 'ansicht.einstellungen' }],
  [{ system: 'Services' }],
  [{ system: 'Hide' }, { system: 'HideOthers' }, { system: 'ShowAll' }],
  [{ beenden: true }],
];

interface Hauptmenue {
  titel: string;
  rolle?: Untermenue['rolle'];
  abschnitte: Abschnitt[];
}

function aufbau(plattform: Plattform): Hauptmenue[] {
  const mac = plattform === 'mac';
  return [
    ...(mac ? [{ titel: T.app, abschnitte: APP_MAC }] : []),
    { titel: T.menue.ablage, abschnitte: ablage(plattform) },
    { titel: T.menue.bearbeiten, abschnitte: BEARBEITEN },
    { titel: T.menue.ansicht, abschnitte: ansicht(plattform) },
    { titel: T.menue.gehe, abschnitte: [[{ rest: 'navigation' }]] },
    { titel: T.menue.fenster, rolle: 'fenster', abschnitte: mac ? FENSTER_MAC : FENSTER_ANDERE },
    { titel: T.menue.hilfe, rolle: 'hilfe', abschnitte: mac ? [[{ rest: 'hilfe' }]] : [[{ rest: 'hilfe' }], [{ ueber: true }]] },
  ];
}

const NAMEN_TASTEN: Record<string, string> = {
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Enter: 'Enter', Escape: 'Escape',
  Backspace: 'Backspace', Delete: 'Delete', Tab: 'Tab', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', ' ': 'Space',
};
const ZEICHEN_TASTEN = new Set(['=', '-', ',', '.', ';', "'", '/', '[', ']', '\\', '`']);
const ZUSAETZE: Record<string, string> = { Mod: 'CmdOrCtrl', Shift: 'Shift', Alt: 'Alt', Ctrl: 'Ctrl' };

/**
 * Kürzel des Registers ("Mod+Shift+K", "F2", "Mod+=") als Beschleuniger des Menüs ("CmdOrCtrl+Shift+K").
 * Null, wenn das Menü die Taste nicht darstellen kann oder sie ohne Zusatztaste das Tippen stören würde.
 */
export function beschleuniger(kuerzel: string): string | null {
  const ende = kuerzel.endsWith('++') ? kuerzel.length - 1 : kuerzel.lastIndexOf('+') + 1;
  const taste = kuerzel.slice(ende);
  const zusaetze = ende > 0 ? kuerzel.slice(0, ende - 1).split('+') : [];
  if (zusaetze.some((z) => !ZUSAETZE[z])) return null;
  const funktionstaste = /^F([1-9]|1\d|2[0-4])$/.test(taste);
  let name: string | undefined;
  if (/^[a-z0-9]$/i.test(taste)) name = taste.toUpperCase();
  else if (funktionstaste) name = taste;
  else if (ZEICHEN_TASTEN.has(taste)) name = taste;
  else name = NAMEN_TASTEN[taste];
  if (!name || (zusaetze.length === 0 && !funktionstaste)) return null;
  return [...zusaetze.map((z) => ZUSAETZE[z]), name].join('+');
}

export interface MenueQuellen {
  befehle: Befehl[];
  plattform: Plattform;
  /** Gültiges Kürzel eines Befehls für diese Plattform (aus dem Register). */
  kuerzel: (b: Befehl) => string | null;
  zuletzt: ZuletztEintrag[];
}

/** Baut die Menüleiste: Hauptmenüs mit Untermenüs; leere Abschnitte und Menüs entfallen, Trenner nur dazwischen. */
export function menueAufbauen(q: MenueQuellen): Untermenue[] {
  const plan = aufbau(q.plattform);
  const benannt = new Set<string>();
  const praefixe: string[] = [];
  const sammeln = (abschnitte: Abschnitt[]): void => {
    for (const baustein of abschnitte.flat()) {
      if ('befehl' in baustein) benannt.add(baustein.befehl);
      else if ('praefix' in baustein) praefixe.push(baustein.praefix);
      else if ('unter' in baustein) sammeln(baustein.abschnitte);
    }
  };
  plan.forEach((m) => sammeln(m.abschnitte));
  const vergeben = new Set<string>();
  const belegt = new Set(SYSTEM_KUERZEL);
  const tasteVon = (b: Befehl): string | null => {
    const kuerzel = q.plattform === 'mac' ? q.kuerzel(b) : null;
    return kuerzel ? beschleuniger(kuerzel) : null;
  };
  // Teilt sich ein Befehl des Editors die Taste mit einem der Hülle (Mod+K: Link und Schnellsuche), zeigt nur der
  // der Hülle sie; im Editor entscheidet die Auswahl, wer sie bekommt.
  const tastenDerHuelle = new Set(q.befehle.filter((b) => !b.imEditor).map(tasteVon).filter((t): t is string => !!t));

  const befehlPunkt = (b: Befehl): MenuePunkt => {
    vergeben.add(b.id);
    // Ein Schalter trägt einen Haken, und im Untermenü reicht der kurze Name: Er nennt nur, was geschaltet wird.
    const titel = T.menueTitel[b.id] ?? b.kurz ?? b.titel;
    const schalter = b.an ? { schalter: true as const } : {};
    const taste = tasteVon(b);
    if (!taste || belegt.has(taste) || (b.imEditor && tastenDerHuelle.has(taste))) return { art: 'befehl', id: b.id, titel, ...schalter };
    belegt.add(taste);
    return { art: 'befehl', id: b.id, titel, beschleuniger: taste, ...schalter };
  };

  const punkteAus = (baustein: Baustein): MenuePunkt[] => {
    if ('befehl' in baustein) {
      const b = q.befehle.find((x) => x.id === baustein.befehl);
      return b && !vergeben.has(b.id) ? [befehlPunkt(b)] : [];
    }
    if ('praefix' in baustein) {
      return q.befehle.filter((b) => b.id.startsWith(baustein.praefix) && !vergeben.has(b.id) && !benannt.has(b.id)).map(befehlPunkt);
    }
    if ('rest' in baustein) {
      const frei = (b: Befehl) => !vergeben.has(b.id) && !benannt.has(b.id) && !praefixe.some((p) => b.id.startsWith(p));
      return q.befehle.filter((b) => b.gruppe === baustein.rest && frei(b)).map(befehlPunkt);
    }
    if ('system' in baustein) return [{ art: 'system', was: baustein.system, titel: SYSTEM_TITEL[baustein.system] }];
    if ('ueber' in baustein) return [{ art: 'ueber', titel: T.menue.ueber }];
    if ('beenden' in baustein) return [{ art: 'beenden', titel: T.menue.beenden, ...(q.plattform === 'mac' ? { beschleuniger: BEENDEN_KUERZEL } : {}) }];
    if ('zuletzt' in baustein) {
      const eintraege: MenuePunkt[] = q.zuletzt
        .slice(0, ZULETZT_HOECHSTENS)
        .map((z) => ({ art: 'zuletzt', id: z.id, titel: z.name, seite: z.seite }));
      return [{ art: 'unter', titel: T.menue.zuletzt, punkte: eintraege.length > 0 ? eintraege : [{ art: 'leer', titel: T.menue.zuletztLeer }] }];
    }
    const unter: Untermenue = { art: 'unter', titel: T.menue[baustein.unter], punkte: abschnitteAus(baustein.abschnitte) };
    return unter.punkte.length > 0 ? [unter] : [];
  };

  const abschnitteAus = (abschnitte: Abschnitt[]): MenuePunkt[] => {
    const punkte: MenuePunkt[] = [];
    for (const abschnitt of abschnitte) {
      const neu = abschnitt.flatMap(punkteAus);
      if (neu.length === 0) continue;
      if (punkte.length > 0) punkte.push({ art: 'trenner' });
      punkte.push(...neu);
    }
    return punkte;
  };

  return plan
    .map((m): Untermenue => ({ art: 'unter', titel: m.titel, rolle: m.rolle, punkte: abschnitteAus(m.abschnitte) }))
    .filter((m) => m.punkte.length > 0);
}

/** Alle Befehlspunkte (auch in Untermenüs), etwa um ihre Verfügbarkeit nachzuführen. */
export function befehlsPunkte(menue: MenuePunkt[]): Extract<MenuePunkt, { art: 'befehl' }>[] {
  return menue.flatMap((p) => (p.art === 'befehl' ? [p] : p.art === 'unter' ? befehlsPunkte(p.punkte) : []));
}
