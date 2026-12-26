/**
 * Alle Zahlen der Schreibseite an einem Ort: Blatt, Papier, Werkzeuge, Eingabe und Ansicht.
 * Längen in Blattpixeln (CSS-Pixel bei Zoom 1), Zeiten in ms.
 */

/** Farben der Tinte als Namen der Palette (`--kt-<name>`); in der Datei steht dazu der Wert des Schemas Hell. */
export const TINTEN = [
  { id: 'text', name: 'Schwarz' },
  { id: 'farbe-blau', name: 'Blau' },
  { id: 'farbe-rot', name: 'Rot' },
  { id: 'farbe-gruen', name: 'Grün' },
  { id: 'farbe-lila', name: 'Lila' },
] as const;

export type TintenName = (typeof TINTEN)[number]['id'];

/**
 * Farben des Markers (Stufe 5) als Namen der Palette (`--kt-mark-<name>`), wie im Entwurf 01. Im Schema Hell sind es
 * deckende Pastelltöne; gezeichnet wird ein durchscheinender Ton, der über dem Papier genau diesen Wert ergibt
 * (`zeichnen/farben.ts`), darum scheinen Linien und Tinte durch.
 */
export const MARKER_FARBEN = [
  { id: 'mark-gelb', name: 'Gelb' },
  { id: 'mark-gruen', name: 'Grün' },
  { id: 'mark-blau', name: 'Blau' },
  { id: 'mark-pink', name: 'Pink' },
  { id: 'mark-orange', name: 'Orange' },
] as const;


/**
 * Seitenformate eines Hefts (Stufe 4) in Millimetern, hochkant. Alle Formate teilen einen Maßstab (`heft.pixelJeMm`): A5
 * hochkant ist so breit wie ein neues Blatt (800 Blattpixel) und füllt eingepasst die Breite des iPad mini; A4 ist
 * entsprechend größer, damit die Zeilen auf jedem Format gleich hoch sind wie auf Papier. Quadrat hat die Breite von A5.
 */
export const SEITENFORMATE = [
  { id: 'a5', breiteMm: 148, hoeheMm: 210 },
  { id: 'a4', breiteMm: 210, hoeheMm: 297 },
  { id: 'quadrat', breiteMm: 148, hoeheMm: 148 },
] as const;
export type SeitenFormat = (typeof SEITENFORMATE)[number]['id'];

export const LAGEN = ['hoch', 'quer'] as const;
export type Lage = (typeof LAGEN)[number];

export const VORGABEN = {
  blatt: {
    /**
     * Breite eines neuen Blatts und Bezug des Maßstabs beim Einpassen (`ansicht.einpassenHoechstens`). Eine Seite wird
     * beim Schreiben nicht breiter; ist die Schreibfläche breiter (quer), liegt neben der Seite der Tisch.
     */
    breite: 800,
    /**
     * Höhe einer Seite eines Blatts (`seiten.ts`); ein neues Blatt hat eine Seite. Die Datei nennt keine
     * Seitenzahl, sie ergibt sich aus ihrer Höhe durch diesen Wert: Er gehört damit zum Format (docs/FORMAT.md) und
     * ändert sich nicht, ohne dass vorhandene Blätter anders geteilt würden.
     */
    seitenhoehe: 1200,
    /** Zeilenhöhe von "Liniert" (`papier/katalog.ts`) und Raster älterer Dateien ohne Vorlage. */
    zeilenhoehe: 72,
    /** Erste Linie liegt so weit unter dem oberen Rand (Platz für eine Überschrift). */
    linienOben: 96,
    /**
     * Grenzen der Angaben aus einer Datei (Blattpixel): Eine fremde oder beschädigte Datei darf weder ein riesiges Blatt
     * noch ein winziges Muster erzwingen, an dem die Ansicht hängen bliebe.
     */
    grenzen: {
      breite: { min: 100, max: 4000 },
      hoehe: { min: 100, max: 1_000_000 },
      zeilenhoehe: { min: 16, max: 400 },
    },
  },
  /** Buchseite unter der Tinte (`buchseite.ts`), Maße in Blattpixeln. */
  buchseite: {
    /** Abstand eines neuen Zettels unter seiner Kachel und seine Höhe. */
    zettelAbstand: 6,
    zettelHoehe: 262,
    /** Kästchen des Zettels. */
    zettelKaro: 18,
    /** Kleiner gezogen entsteht kein Rahmen. */
    kachelMin: { w: 40, h: 30 },
    /** Rand um eine offene Kachel. */
    kachelRand: 10,
    /** Rand um die ganze Seite und Platz der Fußleiste, in Pixeln der Fläche. */
    seitenRand: 16,
    fussPlatz: 76,
    /** Breiten, in denen BücherFreunde das Bild der Seite liefert. */
    bildBreiten: [800, 1600, 3200],
  },
  stift: {
    farbe: 'text' as TintenName,
    /** Drei Stärken des Füllers als Grunddurchmesser in Blattpixeln. */
    staerken: [
      { wert: 2.5, name: 'Fein' },
      { wert: 3.5, name: 'Mittel' },
      { wert: 6, name: 'Breit' },
    ],
    staerke: 3.5,
    /** Druck ohne Druckmeldung (Maus). */
    druckOhneMessung: 0.5,
  },
  /**
   * Marker (Stufe 5): breit, gleichmäßig (ohne Einfluss des Drucks), liegt unter der Tinte. Stärken wie im Entwurf 01;
   * ein Marker über einer Zeile von 72 Blattpixeln deckt mit "Mittel" etwa die Höhe der Kleinbuchstaben.
   */
  marker: {
    farbe: 'mark-gelb',
    staerken: [
      { wert: 12, name: 'Fein' },
      { wert: 18, name: 'Mittel' },
      { wert: 26, name: 'Breit' },
    ],
    staerke: 18,
  },
  /**
   * Bleistift (Stufe 5): körnige Linie, Breite und Deckung je Punkt aus Druck und Höhenwinkel der Rohdaten
   * (`bleistift.ts`). Die Stärke ist die Breite bei mittlerem Druck und senkrechtem Stift; flach gehalten wird die Linie
   * bis `breiteFlach`-mal so breit und blasser, wie beim Schattieren mit der Seite der Mine.
   */
  bleistift: {
    staerken: [
      { wert: 2, name: 'Fein' },
      { wert: 3, name: 'Mittel' },
      { wert: 5, name: 'Breit' },
    ],
    staerke: 3,
    /** Breite bei Druck 0 und 1 (Anteil der Stärke), senkrecht gehalten. */
    breiteDruck: { min: 0.55, max: 1.45 },
    /** So viel breiter ganz flach gehalten (Höhenwinkel 0). */
    breiteFlach: 2.2,
    /** Deckung bei Druck 0 und 1, senkrecht gehalten; flach gehalten blasser bis `deckungFlach`. */
    deckungDruck: { min: 0.3, max: 1 },
    deckungFlach: 0.45,
    /** Deckung in so vielen Stufen (Körnung): Abschnitte gleicher Stufe werden gemeinsam gezeichnet. */
    stufen: 8,
    /** Ein Abschnitt ist mindestens so lang (Anteil der Stärke), kürzere gehen im Nachbarn auf. */
    abschnittMin: 3,
    /** Größe der Körnung in Gerätepixeln (Kantenlänge der Kachel des Musters). */
    koernung: 64,
    /** Höchste Deckung der Körnung (voll gedrückt): Graphit deckt nie ganz, etwas Papier scheint immer durch. */
    deckungHoechstens: 0.82,
    /** Weiche Kante eines Korns (Anteil des Rauschens): größer wirkt grauer und ruhiger, kleiner körniger. */
    weich: 0.35,
  },
  /** Lasso (Stufe 5): Auswahl, Verschieben, Kopieren und Einfügen. */
  lasso: {
    /** Ausgewählt ist ein Strich, wenn mindestens dieser Anteil seiner Punkte im Lasso liegt. */
    anteil: 0.8,
    /** Ein Lasso mit weniger Weg (Pixel der Fläche) ist ein Tippen: Auswahl aufheben. */
    tippenPixel: 6,
    /** Rand um die Auswahl (Pixel der Fläche), so weit greift der Stift die Auswahl zum Verschieben. */
    rand: 10,
    /** Duplizieren und Einfügen am selben Ort setzen so weit versetzt ein (Blattpixel). */
    versatz: 24,
  },
  /**
   * Formen (Entwurf Schreibseite 02): Linie, Pfeil, Rechteck, Kreis bzw. Ellipse und Dreieck als Objekte. Neue
   * Formen nehmen Farbe und Stärke des Füllers. Schwellen der Erkennung wie im abgenommenen Entwurf; Längen in
   * Blattpixeln, wo nicht "Pixel der Fläche" dabeisteht.
   */
  formen: {
    /** Längenangabe an einer Linie: sehr dünn und blass, damit sie die Zeichnung nicht stört. */
    massGewicht: 300,
    massDeckung: 0.6,
    massSchrift: 'system-ui, sans-serif',
    /** So lange still halten (ms), bis aus dem Strich die Form wird. */
    halteMs: 500,
    /** Bewegung bis hierhin (Pixel der Fläche) gilt beim Halten noch als still. */
    ruhePx: 5,
    /** Kürzere Striche (Punkte, Häkchen) werden nie zur Form. */
    mindestLaenge: 24,
    /** Linie: größter Abstand der Punkte zur Verbindung von Anfang und Ende, Anteil ihrer Länge (mindestens 4 px). */
    linieAbweichung: 0.07,
    /** Eine Linie ist nahezu gerade: die Verbindung misst mindestens diesen Anteil des Wegs. */
    linieSehne: 0.6,
    /** Geschlossen: Lücke zwischen Anfang und Ende höchstens dieser Anteil der größeren Seite. */
    geschlossenAnteil: 0.22,
    /**
     * Und höchstens dieser Anteil der Ausdehnung quer zur Längsachse: Ein u, v oder n mit schmaler Öffnung bleibt offen,
     * auch wenn die Öffnung klein gegenüber seiner Höhe ist.
     */
    geschlossenQuer: 0.5,
    /** Quer zur Längsachse misst eine geschlossene Form mindestens so viel; schmale Schleifen der Schrift bleiben Striche. */
    mindestDicke: 10,
    /** Vieleck: mittlerer Abstand der Punkte zum Vieleck höchstens dieser Anteil der Diagonale. */
    eckenFehler: 0.05,
    /** Ellipse: mittlere Abweichung vom Einheitskreis nach der Einpassung. */
    ellipseFehler: 0.11,
    /** Achsen höchstens so verschieden (Anteil der größeren): Kreis. */
    kreisAnteil: 0.14,
    /** Fast waagrecht oder senkrecht (Grad) wird genau, beim Erkennen. */
    winkelFangGrad: 6,
    /** Beim Aufziehen und an den Endgriffen rastet die Linie enger (Grad). */
    ziehenFangGrad: 4,
    /** Der Drehgriff rastet je Vierteldrehung (Grad). */
    drehFangGrad: 5,
    /** Kleiner bleibt keine Form (Aufziehen, Antippen erzeugt nichts). */
    mindestGroesse: 6,
    /** Fangweite der Griffe und des Antippens in Pixeln der Fläche, gleich bei jedem Zoom (Fingerbreite). */
    griffPx: 22,
    /** Radius eines Griffs und Abstand des Drehgriffs über dem Rahmen in Pixeln der Fläche. */
    griffRadiusPx: 7,
    drehAbstandPx: 34,
    /** Deckkraft der Füllung (in der Farbe des Umrisses). */
    fuellDeckung: 0.18,
    /** Spitze des Pfeils: Länge mindestens `min`, sonst Stärke mal `faktor`, halber Öffnungswinkel in Radiant. */
    pfeilSpitze: { min: 11, faktor: 3.4, winkel: 0.5 },
    /** Duplizieren setzt so weit versetzt ein. */
    versatz: 24,
    /** Ein Ring wird zur Erkennung in so viele gleich weite Punkte geteilt, eine Ellipse mit so vielen Ecken gezeichnet. */
    ringPunkte: 72,
    ellipseEcken: 56,
  },
  radierer: {
    /** Durchmesser des Radierers in Pixeln der Fläche (unabhängig vom Zoom). */
    staerken: [
      { wert: 12, name: 'Klein' },
      { wert: 24, name: 'Mittel' },
      { wert: 44, name: 'Groß' },
    ],
    staerke: 24,
  },
  eingabe: {
    /**
     * Kontakte, deren Breite oder Höhe darüber liegt (CSS-Pixel), gelten als Hand. iPadOS meldet für einen Finger das
     * Doppelte seines Berührungsradius, je nach Druck rund 40 bis 75 Pixel; ein Handballen liegt deutlich darüber.
     */
    handAbPixel: 80,
    /** Ein Finger rollt erst nach so viel Bewegung (CSS-Pixel). */
    rollenAbPixel: 8,
    /** Tippen mit zwei oder drei Fingern: höchstens so lange und so weit bewegt. */
    tippenHoechstensMs: 350,
    tippenHoechstensPixel: 10,
    /** Kein Mehrfinger-Tippen so kurz nach dem Stift (abgelegte Hand). */
    tippenNachStiftMs: 300,
    /** Doppeltippen mit einem Finger passt die Breite ein. */
    doppeltippenMs: 320,
    /** Ein Finger, so lange still (höchstens `tippenHoechstensPixel` bewegt), drückt lange (Farbe vom Blatt). */
    langDrueckenMs: 550,
    /**
     * Blättern (Stufe 3,, `blaettern.ts`): Ein Finger wischt waagrecht (mindestens doppelt so weit wie
     * senkrecht), wo die Seite in dieser Richtung nicht weiter rollt; ab dieser Strecke (CSS-Pixel) kommt die nächste
     * oder vorige Seite, nach der letzten Seite eines Blatts im Stapel das nächste Blatt.
     */
    blaetternAbPixel: 70,
    waagrechtVerhaeltnis: 2,
  },
  /**
   * Doppeltippen mit dem Stift (`eingabe/doppeltipp.ts`): höchste Dauer und Bewegung eines Tipps (schon ein
   * halber Millimeter ist ein Strich), höchste Pause zwischen beiden, die zugleich vor dem ersten mindestens nötig ist, und ihr Abstand in CSS-Pixeln (rund ein Millimeter, enger als die Punkte eines Umlauts).
   */
  doppeltipp: { dauerMs: 200, pauseMs: 300, wegPixel: 3, abstandPixel: 8 },
  /**
   * Lineal und Geodreieck (`zeichenhilfe.ts`). Maße in CSS-Pixeln der Fläche: Die Hilfe liegt auf dem
   * Bildschirm, das Blatt rollt darunter; ihre Skala zeigt Millimeter des Blatts im jeweiligen Zoom.
   */
  hilfe: {
    /** Lineal: Tiefe, Länge als Anteil der Flächenbreite und höchstens. */
    linealTiefe: 64,
    linealAnteil: 0.78,
    linealHoechstens: 1100,
    /** Geodreieck: Länge der Zeichenkante (Hypotenuse) als Anteil der Flächenbreite und höchstens; die Höhe ist die Hälfte. */
    geoAnteil: 0.7,
    geoHoechstens: 640,
    /** Ein Strich, der so nah an einer Kante beginnt (CSS-Pixel), läuft an ihr entlang. */
    fangenPixel: 26,
    /** Anfang oder Ende eines Strichs am Lineal ankern an einem Schnittpunkt, der höchstens so nah liegt (CSS-Pixel). */
    ankerPixel: 14,
    /** Enden vorhandener Linien, die so nah an der Bahn eines Strichs am Lineal liegen (CSS-Pixel), sind Ankerpunkte. */
    endPixel: 3,
    /** Linien am Lineal wachsen zusammen, wenn sie höchstens so weit neben derselben Geraden liegen (CSS-Pixel). */
    vereinenPixel: 2,
    /** Runder Griff zum Drehen: Halbmesser und Abstand zum Ende des Lineals. */
    griffRadius: 17,
    griffAbstand: 14,
    /** Einrasten: so nah (Grad) an einem ganzen Grad bzw. an 15 Grad springt die Hilfe hin. */
    rastenGrad: 0.5,
    rastenTypisch: 3,
  },
  /** Hefte mit festen Seiten (Stufe 4, docs/FORMAT.md, Abschnitt Handschrift). */
  heft: {
    format: 'a5' as SeitenFormat,
    lage: 'hoch' as Lage,
    /** Blattpixel je Millimeter Papier: A5 (148 mm) ist 800 Blattpixel breit wie ein neues Blatt. */
    pixelJeMm: 800 / 148,
  },
  /** Vorschau eines Blatts auf einer Kachel des Bereichs (Stufe 3). */
  vorschau: {
    /** Höhe je Breite des Ausschnitts, wie das Bild der Kachel (3:4 hochkant). */
    verhaeltnis: 4 / 3,
    /** Linien des Papiers in Blattpixeln: Verkleinert auf die Kachel bleiben sie so gut einen halben Pixel stark. */
    linienStaerke: 2.5,
    /** Rücken am Deckblatt eines Hefts, Anteil der Seitenbreite. */
    rueckenAnteil: 0.025,
    /**
     * Rand um die beschriebene Fläche im Bild einer Notiz (Block, Karte, PDF; Stufe 6) in Blattpixeln, zuzüglich der
     * Breite des breitesten Markers oder Bleistifts: eine halbe Zeile, damit die Schrift nicht am Rand klebt.
     */
    bildRand: 36,
  },
  /** Übersicht des Bereichs Handschrift (Stufe 3): Ziehen, Wegwischen, Rückgängig. */
  bereich: {
    /** Finger lange drücken, dann ziehen (ms); vorher bewegt rollt die Übersicht. */
    ziehenNachMs: 380,
    /** Maus und Stift ziehen ab dieser Strecke (CSS-Pixel). */
    ziehenAbPixel: 6,
    /** Ein Finger bewegt sich so weit, bevor entschieden wird: wischen (waagrecht) oder rollen (CSS-Pixel). */
    wischenEntscheidenPixel: 10,
    /** Waagrecht so weit gewischt legt die Kachel in den Papierkorb (CSS-Pixel). */
    wegwischenAbPixel: 90,
    /** Auf eine Stapelkachel abgelegt (statt davor oder danach) im mittleren Teil ihrer Breite. */
    stapelMitte: { von: 0.2, bis: 0.8 },
    /** Nach Ziehen oder Wischen wird ein Klick so lange nicht als Öffnen gewertet (ms). */
    klickSperreMs: 350,
    /**
     * So lange steht die Meldung mit "Rückgängig" nach dem Wegwischen (ms); erst danach geht das Blatt wirklich in den
     * Papierkorb des Speichers, den keiner der Speicher zurückgeben kann.
     */
    rueckgaengigMs: 6000,
  },
  ansicht: {
    /** Langes Drücken trifft einen Strich so nah am Finger (CSS-Pixel). */
    langDrueckenRadius: 12,
    /**
     * Eingepasst gilt die Blattbreite über die kürzere Bildschirmseite, höchstens über die Breite der Fläche und
     * höchstens in diesem Zoom (Nutzer: "Quer gleiche Zeilenhöhe"). Die kürzere Seite ändert sich beim Drehen nicht, die
     * Schrift bleibt gleich groß und an ihrer Stelle. Die Obergrenze 1 gilt für breite Fenster am Rechner und große
     * iPads: Bei Zoom 1 ist ein Blattpixel ein CSS-Pixel, das Maß, in dem die Datei und die Stärken der Werkzeuge
     * angelegt sind; die Zeile misst dann 72 CSS-Pixel, so viel wie die abgenommenen 67 am iPad mini. CSS-Pixel sind
     * auf den üblichen Leseabstand jedes Geräts bezogen, die Zeile wirkt also überall etwa gleich groß, statt mit der
     * Bildschirmgröße zu wachsen (ein Bildschirm mit 1080 Pixeln Höhe ergäbe sonst 97 CSS-Pixel je Zeile).
     */
    einpassenHoechstens: 1,
    zoomMin: 0.25,
    zoomMax: 6,
    /** Verzögerung des Ausrollens je Bild. */
    ausrollenFaktor: 0.94,
    /** Unter dieser Geschwindigkeit (Pixel je Bild) hört das Ausrollen auf. */
    ausrollenAb: 0.4,
    /** Zoomanzeige steht so lange (ms). */
    anzeigeMs: 900,
  },
  /** Korrekturgesten über erkannten Wörtern (korrektur/gesten.ts), in CSS-Pixeln und Anteilen. */
  korrektur: {
    /** Antippen: kürzer als so viele Pixel und Millisekunden. */
    tippenPx: 8,
    tippenMs: 350,
    /** Senkrechter Strich: so hoch wie mindestens dieser Anteil des Worts, höchstens so breit im Verhältnis zur Höhe. */
    senkrechtHoeheAnteil: 0.6,
    senkrechtBreiteAnteil: 0.25,
    /** und kaum länger als seine Höhe (gerade). */
    senkrechtGerade: 1.3,
    /** Trennen nur innerhalb des Worts, nicht an seinen Rändern (Anteil der Breite). */
    trennenRand: 0.15,
    /** Kreis: Anfang und Ende so nah (Anteil der größeren Seite) und Weg mindestens dieser Anteil des Ellipsenumfangs. */
    kreisOffen: 0.35,
    kreisUmfang: 0.75,
    /** Kritzeln: so oft die Richtung waagrecht wechseln, Weg mindestens so oft die Breite. */
    kritzelWenden: 3,
    kritzelWeg: 2.5,
    /** Richtungswechsel zählt erst ab so vielen Pixeln Bewegung (Zittern zählt nicht). */
    wendeAbPx: 4,
    /** Ein Wort gilt als getroffen, wenn der Strich diesen Anteil seiner Fläche überdeckt. */
    kritzelDeckung: 0.35,
    /** Über einem Wort neu geschrieben: dieser Anteil der Fläche des Strichs liegt im Wort. */
    ueberschreibenDeckung: 0.5,
  },
  verlauf: {
    /** Schritte zum Rückgängigmachen je offenem Blatt. */
    hoechstens: 500,
    /** Schritte für Lineal und Geodreieck, getrennt vom Blatt. */
    nebenHoechstens: 100,
    /** Drehen mit dem Mausrad: Rasten in diesem Abstand werden ein Schritt (Millisekunden). */
    buendelMs: 800,
  },
  /**
   * Kacheln (Stufe 5, Recherche 10, Abschnitt 3.4): Fertige Striche zeichnet ein Worker in Kacheln fester Größe je
   * Zoomstufe; der entstehende Strich bleibt im Vordergrund. iOS begrenzt den Speicher aller Leinwände einer Seite,
   * darum gibt es höchstens `hoechstens` Kacheln (je 1 MB bei 512 x 512 Gerätepixeln), die ältesten außer Sicht gehen.
   */
  kacheln: {
    /** Kantenlänge einer Kachel in Gerätepixeln. */
    groesse: 512,
    /**
     * Gezeichnet wird im Zoom, in dem die Ansicht ruht (auf drei Stellen): Eine Kachel misst dann auf dem Schirm genau
     * ihre Gerätepixel, scharf und ohne Fugen. Während zwei Finger zoomen, werden die Kacheln nur gestreckt.
     */
    stufeStellen: 3,
    /** Höchstens so viele Kacheln im Speicher. */
    hoechstens: 48,
    /** Vorrat außer Sicht: so viele Kachelreihen über und unter der Sicht werden mitgezeichnet. */
    vorrat: 1,
    /** Gerätepixel je CSS-Pixel höchstens (iPad 2); mehr kostet Speicher ohne sichtbaren Gewinn. */
    faktorHoechstens: 2,
    /** Ohne Worker zeichnet der Hauptfaden je Bild höchstens so lange (ms), damit der Stift flüssig bleibt. */
    hauptBudgetMs: 8,
  },
} as const;
