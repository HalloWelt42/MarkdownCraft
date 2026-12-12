/**
 * Platz der Meldungen neben überlagernden Schichten. Meldungen stehen unten mittig über allem, über der
 * Bildschirmtastatur. Ist eine Schicht offen (Dialog, Schnellsuche, Menü, überlagernde Seitenleiste, Menüs des
 * Editors), lässt sie unten frei, was der Stapel samt Abstand braucht; so liegt keine Meldung auf einem Bedienelement,
 * bei jeder Breite, Schrift und Zahl der Meldungen. Eine kurze Schicht reicht ohnehin nicht so weit hinunter und bleibt,
 * wie sie ist; eine lange wird für die Zeit der Meldungen kürzer und rollt.
 * Höchstens ein Anteil des Platzes über dem Fuß des Stapels geht an die Meldungen. Brauchen sie mehr (kleines Fenster,
 * große Schrift, mehrere lange Meldungen, Tastatur offen), sind die älteren zusammengefasst: Die neueste steht ganz da,
 * darüber eine schmale Zeile "2 weitere Meldungen", die den Stapel aufklappt. Aufgeklappt rollt er im erlaubten Teil
 * und zeigt die neueste; passt er wieder ganz, klappt er von selbst zu (Nutzerentscheidung 12.12.2026). Die neueste
 * steht immer ganz da: Passt sie allein (mit der Zeile) nicht, rollt nur ihr Text, ihre Tasten bleiben zu sehen
 * (`kuerzen`).
 * Eine Schicht kann eine Grenze setzen (Formel-Werkstatt im Vollbild: nie auf Formelfeld und Schreibfläche); dann
 * gehen höchstens so viele px vom unteren Rand an die Meldungen.
 * Leisten am unteren Rand (Zellauswahl, Tastaturleiste, Schreibfeld, Blättern, Kommentare am Telefon) werden nicht
 * kürzer: Die Meldungen stehen über ihnen (`meldungsAbstand`). Nur eine hohe Leiste, deren Inhalt ohnehin rollt
 * (Kommentare am Telefon), endet so weit unter dem Seitenkopf, dass der Stapel in seiner kleinsten Form dazwischen
 * passt (`meldungsSockel`).
 * Feste Leisten neben dem Inhalt (Seitenleiste, Gliederung, Kommentare als Spalte) bleiben frei: Die Meldungen stehen
 * über dem Inhaltsbereich zentriert (`inhaltsBereich`, `meldungsSpalte`). Reicht dessen Breite nicht, stehen sie über
 * dem ganzen Fenster, und die Leisten weichen wie eine Schicht.
 * Einzige Stelle für diese Regeln: `Meldungen.svelte` misst den Stapel, `zustand/meldungsplatz.svelte.ts` hält das
 * Ergebnis, die Aktionen in `bausteine/schicht.svelte.ts` geben jeder Schicht ihren Teil davon.
 */

export const MELDUNGSPLATZ = {
  /** So viel vom Platz über dem Fuß des Stapels geht höchstens an die Meldungen; der Rest bleibt den Schichten. */
  hoechstensAnteil: 0.5,
  /** Abstand zwischen der obersten Leiste am unteren Rand und den Meldungen darüber, in px. */
  leistenLuecke: 8,
  /** Breite der Meldungen in rem höchstens (wie `width` in `Meldungen.svelte`). */
  breiteRem: 30,
  /** Rand links und rechts der Meldungen im Inhaltsbereich, in rem. */
  randRem: 1,
  /** Schmaler als das (in rem) stehen die Meldungen nicht über dem Inhaltsbereich, sondern über dem Fenster. */
  mindestRem: 18,
} as const;

export interface MeldungsMasse {
  /** Höhe des Fensters in px. */
  fenster: number;
  /** Höhe aller Meldungen samt Abständen zwischen ihnen, ungerollt, in px; 0 ohne Meldung. */
  stapel: number;
  /** Abstand vom unteren Rand des Stapels zum unteren Fensterrand in px (Rand, Leisten, Bildschirmtastatur). */
  unten: number;
  /** Abstand zwischen Stapel und Schicht in px. */
  luecke: number;
  /** Höchstens so viel px vom unteren Fensterrand dürfen die Meldungen belegen (Grenze einer Schicht); ohne: keine. */
  grenze?: number;
  /**
   * Höhe des zusammengefassten Stapels (neueste Meldung, Abstand, Zeile "weitere Meldungen") in px; ohne: Es gibt nichts
   * zusammenzufassen (eine Meldung).
   */
  kurz?: number;
  /** Der Nutzer hat die älteren aufgeklappt. */
  aufgeklappt?: boolean;
}

export interface MeldungsPlatz {
  /** So viel bleibt am unteren Fensterrand frei, in px; 0 ohne Meldung. */
  frei: number;
  /** Der Stapel passt nicht ganz hinein und rollt; er ist dann `frei - unten - luecke` hoch. */
  rollt: boolean;
  /** Die älteren Meldungen sind zusammengefasst; zu sehen sind die neueste und die Zeile darüber. */
  zusammengefasst: boolean;
  /** So viel px ist die neueste (mit der Zeile) zu hoch für den Platz; ihr Text wird um so viel kürzer und rollt. */
  kuerzen: number;
}

/** Platz, den offene Schichten den Meldungen unten lassen. */
export function meldungsPlatz(m: MeldungsMasse, anteil: number = MELDUNGSPLATZ.hoechstensAnteil): MeldungsPlatz {
  if (m.stapel <= 0) return { frei: 0, rollt: false, zusammengefasst: false, kuerzen: 0 };
  const unten = Math.max(0, m.unten);
  const bedarf = Math.ceil(unten + m.stapel + Math.max(0, m.luecke));
  const anteilig = Math.floor(unten + Math.max(0, m.fenster - unten) * anteil);
  const hoechstens = m.grenze === undefined ? anteilig : Math.min(anteilig, Math.max(0, Math.floor(m.grenze)));
  if (bedarf <= hoechstens) return { frei: bedarf, rollt: false, zusammengefasst: false, kuerzen: 0 };
  if (m.kurz !== undefined && m.aufgeklappt) return { frei: hoechstens, rollt: true, zusammengefasst: false, kuerzen: 0 };
  // Zusammengefasst (oder nur eine Meldung): Passt nicht einmal die neueste ganz (winziges Fenster, große Schrift), wird
  // nur ihr Text kürzer; Zeile und Tasten bleiben ganz zu sehen.
  const zusammengefasst = m.kurz !== undefined;
  const knapp = Math.ceil(unten + (m.kurz ?? m.stapel) + Math.max(0, m.luecke));
  return knapp <= hoechstens
    ? { frei: knapp, rollt: false, zusammengefasst, kuerzen: 0 }
    : { frei: hoechstens, rollt: false, zusammengefasst, kuerzen: knapp - hoechstens };
}

export interface SockelMasse {
  /**
   * Höhe des Stapels in seiner kleinsten Form in px: zusammengefasst, vom Text der neuesten nur eine Zeile (weiter wird
   * er nie kürzer). 0 ohne Meldung.
   */
  mindest: number;
  /** Abstand zwischen den Meldungen in px; so viel bleibt auch zwischen Stapel und Seitenkopf. */
  luecke: number;
}

/**
 * Wie viel eine hohe Leiste am unteren Rand (Kommentare am Telefon) unter dem Seitenkopf frei lässt, damit der Stapel
 * in seiner kleinsten Form zwischen beide passt, in px (`--kt-meldungen-sockel`; den Rand unter dem Stapel rechnet CSS
 * dazu). Sonst stünde er über der Leiste und reichte oben über den Kopf hinaus. Ohne Meldung 0.
 */
export function meldungsSockel(m: SockelMasse): number {
  if (m.mindest <= 0) return 0;
  return Math.ceil(m.mindest + Math.max(0, m.luecke) + MELDUNGSPLATZ.leistenLuecke);
}

export interface SchichtMasse {
  /** Unterer Rand der Schicht in px von oben (endet etwa über der Bildschirmtastatur oder in einem Rahmen). */
  schichtUnten: number;
  /** Höhe des Fensters in px. */
  fenster: number;
  /** Platz der Meldungen vom unteren Fensterrand (`MeldungsPlatz.frei`). */
  frei: number;
}

/**
 * Wie viel eine Schicht an ihrem unteren Rand frei lassen muss: der Teil von ihr, der im Platz der Meldungen liegt.
 * Endet sie schon höher (über der Tastatur, die die Meldungen mitzählen, oder in einem Rahmen), entsprechend weniger.
 */
export function schichtFrei(m: SchichtMasse): number {
  if (m.frei <= 0) return 0;
  return Math.max(0, Math.ceil(m.schichtUnten - (m.fenster - m.frei)));
}

export interface LeistenMasse {
  /** Höhe des Fensters in px. */
  fenster: number;
  /** Höhe der Bildschirmtastatur in px (die Meldungen stehen ohnehin über ihr). */
  tastatur: number;
  /** Obere Ränder der offenen Leisten am unteren Rand, in px von oben. */
  oben: readonly number[];
  /** Abstand zwischen der obersten Leiste und den Meldungen in px. */
  luecke: number;
}

/**
 * Wie weit die Meldungen über ihrem gewohnten Platz stehen (`--kt-meldungen-abstand`), damit keine auf einer Leiste am
 * unteren Rand liegt: über der höchsten von ihnen, gezählt ab der Oberkante der Tastatur. Ohne Leiste 0.
 */
export function meldungsAbstand(m: LeistenMasse): number {
  const boden = m.fenster - Math.max(0, m.tastatur);
  const hoehe = Math.max(0, ...m.oben.map((oben) => boden - oben));
  return hoehe > 0 ? Math.ceil(hoehe + Math.max(0, m.luecke)) : 0;
}

/** Waagrechte Strecke in px vom linken Fensterrand. */
export interface Strecke {
  links: number;
  rechts: number;
}

export interface SpaltenMasse {
  /** Breite des Fensters in px. */
  fenster: number;
  /** Feste Leisten neben dem Inhalt, sichtbar. */
  spalten: readonly Strecke[];
}

/**
 * Inhaltsbereich zwischen den festen Leisten: Eine Leiste, deren Mitte links der Fenstermitte liegt, begrenzt ihn
 * links, die übrigen rechts.
 */
export function inhaltsBereich(m: SpaltenMasse): Strecke {
  let links = 0;
  let rechts = m.fenster;
  for (const s of m.spalten) {
    if (s.rechts <= s.links) continue;
    if ((s.links + s.rechts) / 2 < m.fenster / 2) links = Math.max(links, s.rechts);
    else rechts = Math.min(rechts, s.links);
  }
  return { links, rechts: Math.max(links, rechts) };
}

export interface MeldungsSpalte {
  /** Waagrechte Mitte der Meldungen in px. */
  mitte: number;
  /** Breite der Meldungen in px. */
  breite: number;
}

/**
 * Lage der Meldungen über dem Inhaltsbereich (`remPx`: 1 rem in px); `null`, wenn er dafür zu schmal ist: Dann stehen
 * sie über dem ganzen Fenster, und die festen Leisten weichen.
 */
export function meldungsSpalte(bereich: Strecke, remPx: number): MeldungsSpalte | null {
  const verfuegbar = bereich.rechts - bereich.links - 2 * MELDUNGSPLATZ.randRem * remPx;
  if (verfuegbar < MELDUNGSPLATZ.mindestRem * remPx) return null;
  return { mitte: (bereich.links + bereich.rechts) / 2, breite: Math.min(MELDUNGSPLATZ.breiteRem * remPx, verfuegbar) };
}
