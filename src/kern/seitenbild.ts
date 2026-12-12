/**
 * Seitenbild für Drucken und PDF: Papier, Ausrichtung, Ränder, Schriftgröße und Seitenzahlen. Eine Vorgabe für
 * beide Wege (Recherche 13, 5.6), dauerhaft in den Einstellungen. Der Browserdruck übernimmt Ränder und Schrift, das
 * Papier wählt der Druckdialog (WebKit beachtet `@page { size }` nicht); das PDF nimmt alles. Reine Logik ohne
 * Oberfläche.
 */

export type Randart = 'schmal' | 'normal' | 'breit';

/**
 * Ränder in Millimetern; links und rechts gleich. "normal" ist ein Buchrand (Entscheidung des Nutzers): bei A4
 * und 11 pt rund 126 mm Satzbreite, gemessen etwa 72 Zeichen je Zeile (lesbar sind 60 bis 75). "schmal" bleibt für viel
 * Inhalt auf einer Seite, "breit" gibt rund 65 Zeichen.
 */
export interface Raender {
  oben: number;
  unten: number;
  seiten: number;
}

export const RAENDER: Record<Randart, Raender> = {
  schmal: { oben: 12, unten: 15, seiten: 12 },
  normal: { oben: 25, unten: 28, seiten: 42 },
  breit: { oben: 30, unten: 32, seiten: 50 },
};

export const RANDARTEN = Object.keys(RAENDER) as Randart[];

/** Schriftgrößen des Drucks in Punkt. */
export const DRUCK_SCHRIFTGROESSEN = [9, 10, 11, 12, 13] as const;

const PUNKT_JE_MM = 72 / 25.4;

/** Papierformate des PDF (der Browserdruck nimmt das Papier aus seinem Dialog). */
export type Papierformat = 'a4' | 'a5' | 'letter';

/** Maße hochkant in Millimetern und der Name des Formats im Satz. */
export const PAPIER: Record<Papierformat, { breite: number; hoehe: number; satzname: string }> = {
  a4: { breite: 210, hoehe: 297, satzname: 'a4' },
  a5: { breite: 148, hoehe: 210, satzname: 'a5' },
  letter: { breite: 215.9, hoehe: 279.4, satzname: 'us-letter' },
};

export const PAPIERFORMATE = Object.keys(PAPIER) as Papierformat[];

export type Ausrichtung = 'hoch' | 'quer';
export const AUSRICHTUNGEN: Ausrichtung[] = ['hoch', 'quer'];

export interface Seitenbild {
  raender: Randart;
  /** Grundschrift in Punkt; alle Maße des Inhalts wachsen mit. */
  schriftgroesse: number;
  /** "Seite x von y" unten auf jeder Seite, wo der Browser Randfelder kann. */
  seitenzahlen: boolean;
  /** Papier und Ausrichtung des PDF; der Browserdruck nimmt sie aus seinem Dialog. */
  format: Papierformat;
  ausrichtung: Ausrichtung;
}

export const SEITENBILD_VORGABE: Seitenbild = { raender: 'normal', schriftgroesse: 11, seitenzahlen: true, format: 'a4', ausrichtung: 'hoch' };

/**
 * Seitenbild mit gültigen Werten: Unbekanntes aus älteren oder beschädigten Einstellungen fällt auf die Vorgabe,
 * damit kein gespeicherter Wert den Export lahmlegt.
 */
export function seitenbildPruefen(bild: Partial<Seitenbild>): Seitenbild {
  const v = SEITENBILD_VORGABE;
  const schrift = Number(bild.schriftgroesse);
  return {
    raender: bild.raender && bild.raender in RAENDER ? bild.raender : v.raender,
    schriftgroesse: Number.isFinite(schrift) && schrift >= 6 && schrift <= 24 ? schrift : v.schriftgroesse,
    seitenzahlen: typeof bild.seitenzahlen === 'boolean' ? bild.seitenzahlen : v.seitenzahlen,
    format: bild.format && bild.format in PAPIER ? bild.format : v.format,
    ausrichtung: bild.ausrichtung && AUSRICHTUNGEN.includes(bild.ausrichtung) ? bild.ausrichtung : v.ausrichtung,
  };
}

/** Blattmaße in Millimetern nach Format und Ausrichtung. */
export function blattMasse(bild: Seitenbild): { breite: number; hoehe: number } {
  const p = PAPIER[bild.format];
  return bild.ausrichtung === 'quer' ? { breite: p.hoehe, hoehe: p.breite } : { breite: p.breite, hoehe: p.hoehe };
}

/** Breite des Satzspiegels in Punkt (Blatt ohne Ränder links und rechts). */
export function satzbreitePt(bild: Seitenbild): number {
  return (blattMasse(bild).breite - 2 * RAENDER[bild.raender].seiten) * PUNKT_JE_MM;
}

/** Breite eines A4-Blatts in Millimetern; das Seitenbild misst den Satzspiegel daran (Letter ist 6 mm breiter). */
export const A4_BREITE_MM = 210;

/** Satzbreite in Geviert der Druckschrift: so breit legt die Druckansicht ihren Inhalt aus, auch am Bildschirm. */
export function satzbreiteEm(bild: Seitenbild, papierBreiteMm = A4_BREITE_MM): number {
  const breiteMm = papierBreiteMm - 2 * RAENDER[bild.raender].seiten;
  return (breiteMm * PUNKT_JE_MM) / bild.schriftgroesse;
}

function cssText(text: string): string {
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * Inhalt des Randfelds aus einer Vorlage wie "Seite {seite} von {gesamt}" als CSS-Ausdruck
 * (`"Seite " counter(page) " von " counter(pages)`); die Vorlage steht in den Texten und bleibt übersetzbar.
 */
export function seitenzahlInhalt(vorlage: string): string {
  const teile: string[] = [];
  let rest = vorlage;
  const platzhalter = /\{(seite|gesamt)\}/;
  for (let treffer = platzhalter.exec(rest); treffer; treffer = platzhalter.exec(rest)) {
    if (treffer.index > 0) teile.push(cssText(rest.slice(0, treffer.index)));
    teile.push(treffer[1] === 'seite' ? 'counter(page)' : 'counter(pages)');
    rest = rest.slice(treffer.index + treffer[0].length);
  }
  if (rest) teile.push(cssText(rest));
  return teile.join(' ');
}

/**
 * `@page`-Regel des Drucks: Ränder immer (die Tauri-App setzt die Ränder des Dialogs auf 0), dazu auf Wunsch die
 * Seitenzahl im Randfeld unten (Chrome ab 131; WebKit kennt keine Randfelder und übergeht die Angabe).
 */
export function seitenRegel(bild: Seitenbild, angaben: { seitenzahlVorlage: string; schrift: string }): string {
  const r = RAENDER[bild.raender];
  const rand = `margin: ${r.oben}mm ${r.seiten}mm ${r.unten}mm ${r.seiten}mm;`;
  if (!bild.seitenzahlen) return `@page { ${rand} }`;
  const groesse = Math.max(7, bild.schriftgroesse - 2);
  const fuss = `@bottom-center { content: ${seitenzahlInhalt(angaben.seitenzahlVorlage)}; font-family: ${angaben.schrift}; font-size: ${groesse}pt; color: #555; }`;
  return `@page { ${rand} ${fuss} }`;
}
