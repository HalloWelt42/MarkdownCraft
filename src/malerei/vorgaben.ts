/** Feste Werte der Malerei an einem Ort. Was der Nutzer einstellt, steht in `wahl.ts`. */
const MB = 1024 * 1024;

export const MALEREI = {
  blatt: {
    /** Neue Leinwand in Pixeln, Querformat 4:3. */
    breite: 2048,
    hoehe: 1536,
    min: 256,
    /** Längste Seite; darüber reicht der Speicher eines Tablets mit 3 GB nicht für genug Ebenen. */
    max: 4096,
    hintergrund: '#ffffff',
    /** So viele Umbauten (Größe, Drehen, Zuschneiden) nimmt Rückgängig zurück; jeder hält alle Ebenen als PNG. */
    zurueck: 5,
  },
  auswahl: { /** So weit rücken Erweitern und Verkleinern den Rand je Tipp, in Pixeln. */ schritt: 8 },
  speicher: {
    /** Grafikspeicher für alle Ebenen zusammen; daraus folgt, wie viele Ebenen ein Blatt höchstens hat. */
    ebenenBytes: 230 * MB,
    ebenenMin: 3,
    ebenenMax: 40,
    /** So viel Grafikspeicher behält Rückgängig, ältere Schritte liegen gepackt im Arbeitsspeicher. */
    verlaufGrafikBytes: 64 * MB,
    verlaufBytes: 96 * MB,
    schritte: 200,
  },
  kachel: 256,
  /** Bildpunkte des Schirms je CSS-Pixel höchstens. */
  dichteMax: 2,
  stempel: {
    /** Werte je Stempel, siehe `pinsel/strich.ts`. */
    werte: 12,
    /** So viele Stempel zeichnet ein Aufruf. */
    jeAufruf: 4096,
    /** Ein Strich hört nach so vielen Stempeln auf zu wachsen (Schutz vor winzigem Abstand auf langer Strecke). */
    jeStrich: 120_000,
  },
  nass: {
    /** Seiten des mitwandernden Fensters; das kleinste, in das der Pinsel mit Luft passt. */
    fenster: [256, 512, 1024, 2048],
    /** Größter getragener Fleck in Pixeln je Seite; größere Pinsel rechnen gröber. */
    fleck: 512,
  },
  textur: { spitze: 256, korn: 512 },
  ansicht: { zoomMin: 0.05, zoomMax: 32, /** Ab hier zeigt die Ansicht einzelne Pixel. */ pixelAb: 6, /** Drehung rastet in dieser Nähe zu 0, 90, 180, 270 Grad. */ rastGrad: 5 },
  sichern: {
    /** So lange Ruhe nach dem letzten Strich, bevor gesichert wird. */
    ruheMs: 2000,
    /** Mindestabstand zwischen zwei Sicherungen während des Malens. */
    abstandMs: 20_000,
    /** Arbeitet gerade ein anderes Gerät am selben Bild, geht Fertiges schneller hinaus. */
    ruheGemeinsamMs: 1200,
    gemeinsamMs: 5 * 60_000,
    vorschauSeite: 1600,
    /** Längste Seite des Bilds, zu dem das Modell Namen vorschlägt. */
    namenSeite: 1024,
  },
  eingabe: {
    /** Bleibt der Zeiger so lange im Umkreis liegen, wird aus dem Strich eine Form. */
    halteMs: 550,
    haltePx: 5,
    /** Kommt in dieser Zeit ein zweiter Finger dazu, war der Fingerstrich eine Geste. */
    zweiterFingerMs: 140,
    /** Auch später noch, solange der erste Finger kaum von der Stelle kam. */
    zweiterFingerRuhig: { ms: 600, px: 24 },
    /** Tippen mit mehreren Fingern: höchste Dauer und Weg. */
    tippMs: 320,
    tippPx: 14,
    langMs: 480,
    /** Eine Berührung, die breiter ist, gilt als Hand. */
    handPx: 70,
    /** So lange nach dem Stift zählt eine Berührung als Hand, außer für Gesten mit zwei Fingern. */
    nachStiftMs: 350,
    /** Druck von Finger und Maus, die keinen melden. */
    druckOhneMessung: 0.65,
    /** Maus mit Druck aus dem Tempo: langsam drückt fest, ab diesem Tempo (Pixel je ms) kaum noch; `traegheit` glättet. */
    maus: { tempoVoll: 3.2, druckMin: 0.22, druckMax: 1, traegheit: 0.18 },
    /** Ein Schritt des Mausrads. */
    rad: { zoomJePixel: 0.0016, kneifJePixel: 0.008 },
    /** So geneigt liegt der Stift normal in der Hand; erst darüber wirkt die Neigung, ab `neigungVoll` ganz. */
    neigungAb: 0.38,
    neigungVoll: 0.85,
  },
  farben: { zuletzt: 12 },
  konstruktion: {
    /** Fangweite auf dem Schirm in CSS-Pixeln; Stift und Finger brauchen mehr als die Maus. */
    fang: { maus: 9, stift: 16 },
    /** Tippfläche von Objekten und Griffen. */
    treffer: { maus: 6, stift: 14 },
    griff: { maus: 9, stift: 20 },
    /** Sind mehr Formen gewählt, zeigt die Auswahl nur ihren Rahmen; Hunderte Umrisse bremsen jedes Bild. */
    umrisseHoechstens: 60,
    /** Ab diesem Weg wird aus dem Klick ein Ziehen. */
    ziehenAb: 5,
    doppeltMs: 380,
    /** Neue Maßlinien stehen so weit neben dem Gemessenen, im Verhältnis zur Schrift. */
    massAbstand: 1.4,
    massSchrift: 30,
    /** Ein aufgezogener Bogen wölbt sich zuerst um diesen Teil seiner Sehne. */
    woelbung: 0.25,
    raster: { vorgabe: 100, min: 20, max: 500, schritt: 5 },
    /**
     * Hilfslinien: Ein Strich folgt einer, wenn er so nah beginnt und nach `entscheiden` Pixeln höchstens um `grad` von
     * ihr abweicht. Der Griff steht um `griff` neben dem Blatt; weiter als `weg` hinausgezogen verschwindet die Linie.
     */
    hilfslinie: { nah: { maus: 9, stift: 14 }, entscheiden: 10, grad: 20, griff: 13, weg: 30 },
    /** Einfügen und Duplizieren rücken um so viele Pixel zur Seite. */
    versatz: 40,
  },
  /** Fehlt eine Bild- oder Schriftdatei, wird frühestens nach dieser Zeit wieder nach ihr gesehen. */
  mittel: { nochmalMs: 4000 },
  /** Neue Texte, im Verhältnis zur längeren Seite des Blatts. */
  text: { groesse: 1 / 24 },
  fuellen: { schwelle: 0.14, jePixel: 1 / 400 },
} as const;

/** So viele Ebenen passen bei diesen Maßen in das Speicherbudget. */
export function hoechstEbenen(breite: number, hoehe: number): number {
  const s = MALEREI.speicher;
  return Math.max(s.ebenenMin, Math.min(s.ebenenMax, Math.floor(s.ebenenBytes / (breite * hoehe * 4))));
}
