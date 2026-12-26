/**
 * Malkern: hält die Ebenen eines Blatts als Texturen, setzt Striche darauf, mischt die Ebenen zusammen und
 * zeigt das Blatt. Kennt weder Dateien noch Bedienung.
 *
 * Während eines Strichs steht das Ergebnis nur im Puffer: beim trockenen Pinsel die Stempel für sich, beim nassen eine
 * Kopie der Ebene. Erst `strichEnden` schreibt in die Ebene und liefert einen Schritt für Rückgängig.
 */
import { rgbVon } from '../farbe/umrechnen';
import { modusNummer, type Mischmodus } from '../mischmodi';
import { hatFarbe, istNass, type Korn, type Pinsel } from '../pinsel/modell';
import { EIGENE_SPITZE, spitzeBytes } from '../pinsel/spitze';
import { stempelRahmen } from '../pinsel/strich';
import { MALEREI } from '../vorgaben';
import { NasserStrich } from './nass';
import { Gl, Schmutz, type Programm, type Rechteck, type Werte, type Ziel } from './programme';
import * as S from './shader';
import { kornRechnen, spitzeRechnen } from './texturen';
import { KachelSchritt, type Schritt } from './verlauf';

export interface EbenenLage {
  id: string;
  sichtbar: boolean;
  deckkraft: number;
  modus: Mischmodus;
  alphaSperre: boolean;
  /** Nur sichtbar, wo die nächste Ebene darunter ohne Schnittmaske Farbe hat. */
  schnitt: boolean;
  /** Kennung der Fläche, deren Deckung die Ebene zeigt oder verbirgt. */
  maske?: string;
}

export interface BlattLage {
  /** Von unten nach oben. */
  ebenen: readonly EbenenLage[];
  hintergrund: string;
  hintergrundSichtbar: boolean;
  papier: Korn;
  papierStaerke: number;
}

/** Lage des Blatts auf dem Schirm: Bildpunkt = Drehung * Zoom * Punkt + Versatz, in CSS-Pixeln. */
export interface Ansicht {
  x: number;
  y: number;
  zoom: number;
  /** Bogenmaß. */
  drehung: number;
  spiegel: boolean;
}

export const FILTER = ['farbe', 'kontrast', 'weich', 'schaerfen', 'koernung', 'umkehren', 'zweiton', 'tonwerte', 'balance', 'grau', 'stufen'] as const;
export type Filter = (typeof FILTER)[number];
export interface FilterWahl {
  art: Filter;
  werte: readonly [number, number, number];
  dunkel: string;
  hell: string;
}

export interface VerlaufWahl {
  von: { x: number; y: number };
  nach: { x: number; y: number };
  rund: boolean;
  anfang: string;
  /** Ohne Endfarbe läuft der Verlauf ins Durchsichtige aus. */
  ende: string | null;
}

export interface StrichStart {
  ebene: string;
  pinsel: Pinsel;
  /** Durchmesser in Pixeln der Leinwand. */
  groesse: number;
  deckkraft: number;
  alphaSperre: boolean;
  /** Farbe unter das, was schon da ist. */
  dahinter?: boolean;
  /** Wischen nimmt auch auf, was unter der Ebene liegt. */
  unten?: boolean;
  /** Klonstempel: Abstand von der Malstelle zur Quelle. */
  versatz?: readonly [number, number];
}

type Puffer =
  | { art: 'trocken'; start: StrichStart; werte: Werte }
  | { art: 'nass'; start: StrichStart; werte: Werte; nass: NasserStrich }
  | { art: 'ersatz'; start: Pick<StrichStart, 'ebene'>; werte: Werte };

const WERTE = MALEREI.stempel.werte;
const EINHEIT: readonly number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export class Maler {
  readonly gl: Gl;
  private readonly programme: Record<'verlauf' | 'stempel' | 'auftragen' | 'ebene' | 'papier' | 'kopie' | 'ansicht' | 'fleck' | 'ablegen' | 'verschieben' | 'filter' | 'weich' | 'fuellen', Programm>;
  private readonly ebenen = new Map<string, Ziel>();
  private readonly strichZiel: Ziel;
  private readonly unter: Ziel;
  private readonly stufen: [Ziel, Ziel];
  readonly gesamt: Ziel;
  private readonly auswahlZiel: Ziel;
  private readonly weiss: WebGLTexture;
  /** Eingebaute Spitzen nach Namen, eigene nach ihrem Bild. */
  private readonly spitzen = new Map<string, WebGLTexture>();
  private readonly koerner = new Map<Korn, WebGLTexture>();
  private readonly stempelVao: WebGLVertexArrayObject;
  private readonly stempelPuffer: WebGLBuffer;
  private readonly eckVao: WebGLVertexArrayObject;
  private readonly eckPuffer: WebGLBuffer;

  private lage: BlattLage = { ebenen: [], hintergrund: '#ffffff', hintergrundSichtbar: true, papier: 'keins', papierStaerke: 0 };
  private puffer: Puffer | null = null;
  /** Ebene, bis zu der `unter` gilt; null heißt neu rechnen. */
  private unterFuer: string | null = null;
  private readonly schmutz = new Schmutz();
  /** Alles, was der laufende Strich berührt hat, und die Kacheln dazu. */
  private readonly strichSchmutz = new Schmutz();
  private readonly kacheln = new Set<number>();
  mitAuswahl = false;

  constructor(readonly leinwand: HTMLCanvasElement | OffscreenCanvas, readonly breite: number, readonly hoehe: number) {
    const w = (this.gl = new Gl(leinwand));
    const g = w.gl;
    this.programme = {
      stempel: w.programm(S.STEMPEL_V, S.STEMPEL_F),
      auftragen: w.programm(S.FLAECHE_V, S.AUFTRAGEN_F),
      ebene: w.programm(S.FLAECHE_V, S.EBENE_F),
      papier: w.programm(S.FLAECHE_V, S.PAPIER_F),
      kopie: w.programm(S.FLAECHE_V, S.KOPIE_F),
      ansicht: w.programm(S.FLAECHE_V, S.ANSICHT_F),
      fleck: w.programm(S.FLAECHE_V, S.FLECK_F),
      ablegen: w.programm(S.STEMPEL_V, S.ABLEGEN_F),
      verschieben: w.programm(S.FLAECHE_V, S.VERSCHIEBEN_F),
      filter: w.programm(S.FLAECHE_V, S.FILTER_F),
      weich: w.programm(S.FLAECHE_V, S.WEICH_F),
      fuellen: w.programm(S.FLAECHE_V, S.FUELLEN_F),
      verlauf: w.programm(S.FLAECHE_V, S.VERLAUF_F),
    };
    this.strichZiel = w.ziel(breite, hoehe, 'rgba16f');
    this.unter = w.ziel(breite, hoehe, 'rgba8');
    this.stufen = [w.ziel(breite, hoehe, 'rgba8'), w.ziel(breite, hoehe, 'rgba8')];
    this.gesamt = w.ziel(breite, hoehe, 'rgba8');
    this.auswahlZiel = w.ziel(breite, hoehe, 'r8');
    this.weiss = w.graustufen(new Uint8Array([255]), 1, false);
    this.stempelVao = g.createVertexArray();
    this.stempelPuffer = g.createBuffer();
    this.stempelAnbinden(this.stempelVao, this.stempelPuffer, MALEREI.stempel.jeAufruf);
    this.eckVao = g.createVertexArray();
    this.eckPuffer = g.createBuffer();
    this.stempelAnbinden(this.eckVao, this.eckPuffer, 1);
    this.allesNeu();
  }

  private stempelAnbinden(vao: WebGLVertexArrayObject, puffer: WebGLBuffer, anzahl: number): void {
    const g = this.gl.gl;
    g.bindVertexArray(vao);
    g.bindBuffer(g.ARRAY_BUFFER, puffer);
    g.bufferData(g.ARRAY_BUFFER, anzahl * WERTE * 4, g.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) {
      g.enableVertexAttribArray(i);
      g.vertexAttribPointer(i, 4, g.FLOAT, false, WERTE * 4, i * 16);
      g.vertexAttribDivisor(i, 1);
    }
    g.bindVertexArray(null);
  }

  // ---------- Ebenen ----------

  ebene(id: string): Ziel | undefined {
    return this.ebenen.get(id);
  }
  ebeneAnlegen(id: string): Ziel {
    const z = this.gl.ziel(this.breite, this.hoehe, 'rgba8');
    this.ebenen.set(id, z);
    return z;
  }
  /** Nimmt die Ebene heraus, ohne ihre Pixel freizugeben (für Rückgängig). */
  ebeneLoesen(id: string): Ziel | undefined {
    const z = this.ebenen.get(id);
    this.ebenen.delete(id);
    return z;
  }
  ebeneEinhaengen(id: string, z: Ziel): void {
    this.ebenen.set(id, z);
    this.allesNeu();
  }
  ebeneKopieren(von: string, nach: string): void {
    const a = this.ebenen.get(von);
    const b = this.ebenen.get(nach);
    if (a && b) this.gl.kopieren(a, this.ganz, b, 0, 0);
  }
  get ganz(): Rechteck {
    return { x: 0, y: 0, b: this.breite, h: this.hoehe };
  }

  setzeLage(lage: BlattLage): void {
    this.lage = lage;
    this.allesNeu();
  }
  allesNeu(): void {
    this.unterFuer = null;
    this.schmutz.dazu(0, 0, this.breite, this.hoehe);
  }
  /** Teil einer Ebene hat sich außerhalb eines Strichs geändert. */
  geaendert(r: Rechteck): void {
    this.unterFuer = null;
    this.schmutz.dazuRechteck(r);
  }

  // ---------- Auswahl ----------

  /** Graustufen in der Größe des Blatts; null hebt die Auswahl auf. */
  auswahlSetzen(maske: Uint8Array | null): void {
    this.mitAuswahl = !!maske;
    if (maske) this.gl.graustufenSchreiben(this.auswahlZiel, maske);
  }
  private get auswahlWerte(): Werte {
    return { uAuswahl: this.mitAuswahl ? this.auswahlZiel.tex : this.weiss, uGroesse: [this.breite, this.hoehe] };
  }

  // ---------- Striche ----------

  private spitzeTex({ spitze: s, bild }: Pinsel): WebGLTexture {
    if (s === 'rund' || s === 'flach' || (s === 'bild' && !bild)) return this.weiss;
    const schluessel = s === 'bild' ? (bild as string) : s;
    let t = this.spitzen.get(schluessel);
    if (!t) {
      t = s === 'bild' ? this.gl.graustufen(spitzeBytes(schluessel), EIGENE_SPITZE.seite, false) : this.gl.graustufen(spitzeRechnen(s, MALEREI.textur.spitze), MALEREI.textur.spitze, false);
      this.spitzen.set(schluessel, t);
    }
    return t;
  }
  private kornTex(k: Korn): WebGLTexture {
    if (k === 'keins') return this.weiss;
    let t = this.koerner.get(k);
    if (!t) this.koerner.set(k, (t = this.gl.graustufen(kornRechnen(k, MALEREI.textur.korn), MALEREI.textur.korn, true)));
    return t;
  }

  private pinselWerte(p: Pinsel): Werte {
    // Volle Deckung eines Stempels: daran misst der Shader, wie fest gedrückt wird.
    const voll = p.aufbau ? 1 - (1 - Math.min(p.fluss, 0.998)) ** Math.min(1, p.abstand * 1.6) : p.fluss;
    return {
      uSpitze: this.spitzeTex(p), uForm: p.spitze === 'rund' ? 1 : p.spitze === 'flach' ? 2 : 0, uHaerte: p.haerte, uKorn: this.kornTex(p.korn),
      uKornTiefe: p.korn === 'keins' ? 0 : p.kornTiefe, uKornMass: p.kornMass, uKornKontrast: p.kornKontrast, uKornMit: p.kornMit, uVoll: Math.max(voll, 0.001),
    };
  }

  private auftragWerte(start: Pick<StrichStart, 'pinsel' | 'deckkraft' | 'alphaSperre' | 'dahinter'>): Werte {
    const p = start.pinsel;
    return {
      uDeckkraft: start.deckkraft, uNasskante: p.nasskante, uPigment: p.pigment, uRadieren: p.wirkung === 'radieren',
      uAlphaSperre: start.alphaSperre, uDahinter: !!start.dahinter,
    };
  }

  get malt(): boolean {
    return !!this.puffer;
  }

  strichBeginnen(start: StrichStart): boolean {
    const ebene = this.ebenen.get(start.ebene);
    if (!ebene) return false;
    this.verwerfen();
    this.kacheln.clear();
    this.strichSchmutz.leeren();
    const werte = { ...this.pinselWerte(start.pinsel), ...this.auftragWerte(start) };
    if (!istNass(start.pinsel)) {
      this.gl.leeren(this.strichZiel);
      this.puffer = { art: 'trocken', start, werte };
      return true;
    }
    this.unterRechnen(start.ebene);
    this.gl.flaeche(this.programme.kopie, this.strichZiel, undefined, { uBild: ebene.tex, uAus: [0, 0, this.breite, this.hoehe], uZielGroesse: [this.breite, this.hoehe] });
    const nass = new NasserStrich(
      { gl: this.gl, fleck: this.programme.fleck, ablegen: this.programme.ablegen, stempelZeichnen: (s, i) => this.einStempel(s, i) },
      this.strichZiel,
      {
        pinsel: start.pinsel, alphaSperre: start.alphaSperre, unten: start.unten ? this.unter : null, quelle: ebene, versatz: start.versatz ?? [0, 0],
        groessterRadius: (start.groesse * (1 + start.pinsel.neigungGroesse * 0.3)) / 2, werte: { ...werte, ...this.auswahlWerte },
      },
    );
    this.puffer = { art: 'nass', start, werte, nass };
    return true;
  }

  /** Neue Stempel zum laufenden Strich. */
  strichStempel(stempel: Float32Array, faden = 0): void {
    if (!this.puffer || this.puffer.art === 'ersatz' || !stempel.length) return;
    this.merken(stempel);
    if (this.puffer.art === 'nass') this.puffer.nass.malen(stempel, faden);
    else this.stempelZeichnen(this.strichZiel, stempel, this.puffer.start.pinsel, this.puffer.werte);
  }

  /** Den trockenen Strich ganz neu, etwa mit Auslauf oder als Form. */
  strichErsetzen(stempel: readonly Float32Array[]): void {
    if (this.puffer?.art !== 'trocken') return;
    const alt = this.strichSchmutz.rechteck(this.breite, this.hoehe);
    this.schmutz.dazuRechteck(alt);
    if (alt) this.gl.leeren(this.strichZiel, alt);
    this.kacheln.clear();
    this.strichSchmutz.leeren();
    for (const s of stempel) this.strichStempel(s);
  }

  private merken(stempel: Float32Array): void {
    const k = MALEREI.kachel;
    const spalten = Math.ceil(this.breite / k);
    const zeilen = Math.ceil(this.hoehe / k);
    for (let i = 0; i < stempel.length / WERTE; i++) {
      const [x0, y0, x1, y1] = stempelRahmen(stempel, i);
      this.schmutz.dazu(x0, y0, x1, y1);
      this.strichSchmutz.dazu(x0, y0, x1, y1);
      const [sa, sb] = [Math.max(0, Math.floor(x0 / k)), Math.min(spalten - 1, Math.floor(x1 / k))];
      const [za, zb] = [Math.max(0, Math.floor(y0 / k)), Math.min(zeilen - 1, Math.floor(y1 / k))];
      for (let z = za; z <= zb; z++) for (let s = sa; s <= sb; s++) this.kacheln.add(z * spalten + s);
    }
  }

  private stempelZeichnen(ziel: Ziel, stempel: Float32Array, pinsel: Pinsel, werte: Werte): void {
    const g = this.gl.gl;
    this.gl.aufs(ziel);
    this.gl.benutzen(this.programme.stempel, { ...werte, uZiel: [0, 0, ziel.breite, ziel.hoehe] });
    g.enable(g.BLEND);
    if (pinsel.aufbau) {
      g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
    } else {
      g.blendEquation(g.MAX);
      g.blendFunc(g.ONE, g.ONE);
    }
    g.bindVertexArray(this.stempelVao);
    g.bindBuffer(g.ARRAY_BUFFER, this.stempelPuffer);
    const stueck = MALEREI.stempel.jeAufruf * WERTE;
    for (let ab = 0; ab < stempel.length; ab += stueck) {
      const teil = stempel.subarray(ab, ab + stueck);
      // Puffer jedes Mal frisch, sonst wartet der Treiber auf den vorigen Aufruf.
      g.bufferData(g.ARRAY_BUFFER, stueck * 4, g.DYNAMIC_DRAW);
      g.bufferSubData(g.ARRAY_BUFFER, 0, teil);
      g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, teil.length / WERTE);
    }
    g.blendEquation(g.FUNC_ADD);
    g.disable(g.BLEND);
    g.bindVertexArray(null);
  }

  /** Ein einzelner Stempel mit dem Programm, das schon eingestellt ist (nasser Pinsel). */
  private einStempel(stempel: Float32Array, i: number): void {
    const g = this.gl.gl;
    g.bindVertexArray(this.eckVao);
    g.bindBuffer(g.ARRAY_BUFFER, this.eckPuffer);
    g.bufferData(g.ARRAY_BUFFER, stempel.subarray(i * WERTE, (i + 1) * WERTE), g.DYNAMIC_DRAW);
    g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, 1);
    g.bindVertexArray(null);
  }

  /** Verwirft, was im Puffer steht; die Ebene bleibt, wie sie war. */
  verwerfen(): void {
    if (!this.puffer) return;
    if (this.puffer.art === 'nass') this.puffer.nass.beenden();
    this.puffer = null;
    this.schmutz.dazuRechteck(this.strichSchmutz.rechteck(this.breite, this.hoehe));
  }

  /** Schreibt den Puffer in die Ebene; liefert den Schritt für Rückgängig oder null, wenn nichts geschah. */
  strichEnden(): Schritt | null {
    const p = this.puffer;
    const ebene = p && this.ebenen.get(p.start.ebene);
    if (!p || !ebene) return null;
    if (p.art === 'nass') p.nass.beenden();
    const r = this.strichSchmutz.rechteck(this.breite, this.hoehe);
    this.puffer = null;
    if (!r) return null;
    const schritt = this.sichern(p.start.ebene, this.kachelRechtecke());
    const zwischen = this.stufen[0];
    this.gl.flaeche(this.programme.auftragen, zwischen, r, {
      ...p.werte, ...this.auswahlWerte, uEbene: ebene.tex, uStrich: this.strichZiel.tex, uErsetzt: p.art !== 'trocken',
    });
    this.gl.kopieren(zwischen, r, ebene, r.x, r.y);
    this.schmutz.dazuRechteck(r);
    return schritt;
  }

  private kachelRechtecke(): Rechteck[] {
    const k = MALEREI.kachel;
    const spalten = Math.ceil(this.breite / k);
    return [...this.kacheln].map((n) => {
      const x = (n % spalten) * k;
      const y = Math.floor(n / spalten) * k;
      return { x, y, b: Math.min(k, this.breite - x), h: Math.min(k, this.hoehe - y) };
    });
  }
  private alleKacheln(): void {
    const k = MALEREI.kachel;
    const n = Math.ceil(this.breite / k) * Math.ceil(this.hoehe / k);
    for (let i = 0; i < n; i++) this.kacheln.add(i);
    this.strichSchmutz.dazu(0, 0, this.breite, this.hoehe);
    this.schmutz.dazu(0, 0, this.breite, this.hoehe);
  }

  /** Schritt für Rückgängig über Kacheln einer Ebene, ohne Angabe über die ganze. */
  sichern(id: string, rechtecke?: readonly Rechteck[]): Schritt {
    if (!rechtecke) {
      this.kacheln.clear();
      this.alleKacheln();
    }
    return new KachelSchritt(this.gl, () => this.ebenen.get(id), rechtecke ?? this.kachelRechtecke(), (r) => this.geaendert(r));
  }

  // ---------- Ganze Ebene: Füllen, Verschieben, Filter ----------

  /** Farbe durch eine Maske auf die Ebene, wie ein Strich ohne Stempel; ersetzt eine frühere Füllung im Puffer. */
  fuellen(ebene: string, maske: Uint8Array, farbe: string, deckkraft: number, alphaSperre: boolean, pinsel: Pinsel): void {
    if (this.puffer?.art !== 'trocken' && !this.strichBeginnen({ ebene, pinsel, groesse: 1, deckkraft, alphaSperre })) return;
    const m = this.gl.ziel(this.breite, this.hoehe, 'r8');
    this.gl.graustufenSchreiben(m, maske);
    const { r, g, b } = rgbVon(farbe);
    this.gl.flaeche(this.programme.fuellen, this.strichZiel, undefined, { uMaske: m.tex, uFarbe: [r, g, b], uGroesse: [this.breite, this.hoehe] });
    this.gl.freigeben(m);
    this.alleKacheln();
  }

  /** Farbverlauf über die ganze Ebene oder die Auswahl; ersetzt einen früheren Verlauf im Puffer. */
  verlaufen(ebene: string, v: VerlaufWahl, deckkraft: number, alphaSperre: boolean, pinsel: Pinsel): void {
    if (this.puffer?.art !== 'trocken' && !this.strichBeginnen({ ebene, pinsel, groesse: 1, deckkraft, alphaSperre })) return;
    const farbe = (hex: string, a: number): number[] => [...(Object.values(rgbVon(hex)) as number[]).map((w) => w * a), a];
    this.gl.flaeche(this.programme.verlauf, this.strichZiel, undefined, {
      uVon: [v.von.x, v.von.y], uNach: [v.nach.x, v.nach.y], uRund: v.rund, uAnfang: farbe(v.anfang, 1), uEnde: farbe(v.ende ?? v.anfang, v.ende ? 1 : 0),
    });
    this.alleKacheln();
  }

  private ersatzBeginnen(ebene: string): Ziel | null {
    const z = this.ebenen.get(ebene);
    if (!z) return null;
    if (this.puffer?.art !== 'ersatz' || this.puffer.start.ebene !== ebene) {
      this.verwerfen();
      this.kacheln.clear();
      this.strichSchmutz.leeren();
      this.puffer = { art: 'ersatz', start: { ebene }, werte: {} };
    }
    this.alleKacheln();
    return z;
  }

  /** Zeigt die Auswahl (ohne Auswahl die ganze Ebene) an neuer Lage; `matrix` führt von der alten zur neuen (Spalten). */
  verschieben(ebene: string, matrix: readonly number[]): void {
    const z = this.ersatzBeginnen(ebene);
    const zurueck = umkehren(matrix);
    if (!z || !zurueck) return;
    this.gl.flaeche(this.programme.verschieben, this.strichZiel, undefined, { ...this.auswahlWerte, uEbene: z.tex, uZurueck: zurueck, uNurInhalt: false });
  }

  /** Kopiert die Auswahl der Ebene `von` in die leere Ebene `nach`. */
  auswahlKopieren(von: string, nach: string): void {
    const a = this.ebenen.get(von);
    const b = this.ebenen.get(nach);
    if (a && b) this.gl.flaeche(this.programme.verschieben, b, undefined, { ...this.auswahlWerte, uEbene: a.tex, uZurueck: EINHEIT, uNurInhalt: true });
    this.allesNeu();
  }

  filtern(ebene: string, f: FilterWahl): void {
    const z = this.ersatzBeginnen(ebene);
    if (!z) return;
    let weich = z.tex;
    const frei: Ziel[] = [];
    if (f.art === 'weich' || f.art === 'schaerfen') {
      const a = this.gl.ziel(this.breite, this.hoehe, 'rgba16f');
      const b = this.gl.ziel(this.breite, this.hoehe, 'rgba16f');
      frei.push(a, b);
      const radius = Math.max(0.01, f.werte[0] * (f.art === 'weich' ? 120 : 12));
      const groesse = [this.breite, this.hoehe];
      this.gl.flaeche(this.programme.weich, a, undefined, { uBild: z.tex, uRichtung: [1, 0], uRadius: radius, uGroesse: groesse });
      this.gl.flaeche(this.programme.weich, b, undefined, { uBild: a.tex, uRichtung: [0, 1], uRadius: radius, uGroesse: groesse });
      weich = b.tex;
    }
    const farbe = (hex: string) => Object.values(rgbVon(hex)) as number[];
    this.gl.flaeche(this.programme.filter, this.strichZiel, undefined, {
      ...this.auswahlWerte, uEbene: z.tex, uWeich: weich, uFilter: FILTER.indexOf(f.art), uWerte: [...f.werte, 0], uDunkel: farbe(f.dunkel), uHell: farbe(f.hell),
    });
    frei.forEach((x) => this.gl.freigeben(x));
  }

  /** Löscht die Auswahl der Ebene, ohne Auswahl alles; mit Schritt für Rückgängig. */
  leeren(ebene: string): Schritt | null {
    const z = this.ebenen.get(ebene);
    if (!z) return null;
    const s = this.sichern(ebene);
    if (this.mitAuswahl) {
      const zwischen = this.stufen[0];
      // Verschieben aus dem Blatt heraus lässt nur das Loch übrig.
      this.gl.flaeche(this.programme.verschieben, zwischen, undefined, { ...this.auswahlWerte, uEbene: z.tex, uZurueck: [1, 0, 0, 0, 1, 0, -9e5, -9e5, 1], uNurInhalt: false });
      this.gl.kopieren(zwischen, this.ganz, z, 0, 0);
    } else {
      this.gl.leeren(z);
    }
    this.allesNeu();
    return s;
  }

  /** Legt `oben` mit seinem Mischmodus auf `unten`; `oben` bleibt unverändert. */
  vereinen(oben: EbenenLage, unten: string): Schritt | null {
    const a = this.ebenen.get(oben.id);
    const b = this.ebenen.get(unten);
    if (!a || !b) return null;
    const s = this.sichern(unten);
    const zwischen = this.stufen[0];
    this.gl.flaeche(this.programme.ebene, zwischen, undefined, {
      uUnten: b.tex, uEbene: a.tex, uStrich: a.tex, uBasis: b.tex, uArt: 0, uSchnitt: oben.schnitt ? 1 : -1, uEbenenDeckkraft: oben.sichtbar ? oben.deckkraft : 0,
      uModus: modusNummer(oben.modus), ...this.auswahlWerte, ...this.maskenWerte(oben.maske),
    });
    this.gl.kopieren(zwischen, this.ganz, b, 0, 0);
    this.allesNeu();
    return s;
  }

  private maskenWerte(id: string | undefined): Werte {
    const m = id ? this.ebenen.get(id) : undefined;
    return { uMaskeArt: m ? 0 : -1, uMaske: m?.tex ?? this.weiss, uBasisMaske: this.weiss };
  }
  /** Rechnet eine Maske fest in die Ebene; mit Schritt für Rückgängig. */
  maskeEinrechnen(ebene: string, maske: string): Schritt | null {
    const z = this.ebenen.get(ebene);
    if (!z || !this.ebenen.has(maske)) return null;
    const s = this.sichern(ebene);
    const leer = this.gl.ziel(this.breite, this.hoehe, 'rgba8');
    this.gl.leeren(leer);
    this.gl.flaeche(this.programme.ebene, this.stufen[0], undefined, { uUnten: leer.tex, uEbene: z.tex, uStrich: z.tex, uBasis: this.weiss, uArt: 0, uSchnitt: -1, uEbenenDeckkraft: 1, uModus: 0, ...this.auswahlWerte, ...this.maskenWerte(maske) });
    this.gl.freigeben(leer);
    this.gl.kopieren(this.stufen[0], this.ganz, z, 0, 0);
    this.allesNeu();
    return s;
  }
  /** Legt eine Ebene mit dem an, was `zusammensetzen` zuletzt ergeben hat. */
  gesamtUebernehmen(nach: string): void {
    this.gl.kopieren(this.gesamt, this.ganz, this.ebeneAnlegen(nach), 0, 0);
  }
  /** Wie deckend jedes Pixel einer Ebene gemalt ist. */
  deckkraft(id: string): Uint8Array | null {
    const z = this.ebenen.get(id);
    if (!z) return null;
    const pixel = this.gl.lesen(z, this.ganz);
    return Uint8Array.from({ length: pixel.length >> 2 }, (_, i) => pixel[i * 4 + 3]);
  }
  /** Deckung einer Fläche in Graustufen. */
  deckung(id: string): Uint8Array | null {
    const z = this.ebenen.get(id);
    if (!z) return null;
    const pixel = this.gl.lesen(z, this.ganz);
    const aus = new Uint8Array(this.breite * this.hoehe);
    for (let i = 0; i < aus.length; i++) aus[i] = pixel[i * 4 + 3];
    return aus;
  }
  /** Schreibt Graustufen als Deckung in die Fläche, ohne Angabe überall gedeckt. */
  deckungSchreiben(id: string, m?: Uint8Array): void {
    const z = this.ebenen.get(id);
    if (!z) return;
    const pixel = new Uint8Array(this.breite * this.hoehe * 4);
    if (m) for (let i = 0; i < pixel.length; i++) pixel[i] = m[i >> 2];
    else pixel.fill(255);
    this.gl.schreiben(z, this.ganz, pixel);
    this.allesNeu();
  }

  // ---------- Zusammensetzen ----------

  private unterRechnen(aktiv: string): void {
    if (this.unterFuer === aktiv) return;
    const { hintergrund, hintergrundSichtbar, papier, papierStaerke, ebenen } = this.lage;
    const { r, g, b } = rgbVon(hintergrund);
    const start = this.stufen[0];
    this.gl.flaeche(this.programme.papier, start, undefined, { uFarbe: [r, g, b, hintergrundSichtbar ? 1 : 0], uKorn: this.kornTex(papier), uStaerke: papier === 'keins' ? 0 : papierStaerke });
    const bis = ebenen.findIndex((e) => e.id === aktiv);
    const ende = this.kette(ebenen.slice(0, bis < 0 ? ebenen.length : bis), start, this.ganz);
    this.gl.kopieren(ende, this.ganz, this.unter, 0, 0);
    this.unterFuer = aktiv;
  }

  /** Mischt `liste` nacheinander auf `start`; das Ergebnis liegt in einer der beiden Stufen (oder in `start`). */
  private kette(liste: readonly EbenenLage[], start: Ziel, r: Rechteck): Ziel {
    let jetzt = start;
    for (const e of liste) {
      const z = this.ebenen.get(e.id);
      if (!z || !e.sichtbar || e.deckkraft <= 0) continue;
      const basis = e.schnitt ? this.basisVon(e.id) : null;
      if (e.schnitt && !basis) continue;
      const maske = e.maske ? this.ebenen.get(e.maske) : undefined;
      const pm = maske && this.puffer?.start.ebene === e.maske ? this.puffer : null;
      const basisMaske = basis?.lage.maske ? this.ebenen.get(basis.lage.maske) : undefined;
      const p = this.puffer?.start.ebene === e.id ? this.puffer : null;
      const basisLaeuft = basis && this.puffer?.start.ebene === basis.lage.id && this.puffer.art !== 'trocken';
      const ziel = jetzt === this.stufen[0] ? this.stufen[1] : this.stufen[0];
      this.gl.flaeche(this.programme.ebene, ziel, r, {
        ...((p ?? pm)?.werte ?? {}), ...this.auswahlWerte, uUnten: jetzt.tex, uEbene: z.tex, uStrich: this.strichZiel.tex,
        uBasis: basis ? (basisLaeuft ? this.strichZiel.tex : basis.ziel.tex) : this.weiss, uSchnitt: basis ? basis.lage.deckkraft : -1,
        uArt: p ? (p.art === 'trocken' ? 1 : 2) : 0, uMaskeArt: maske ? (pm ? (pm.art === 'trocken' ? 1 : 2) : 0) : -1, uMaske: maske?.tex ?? this.weiss, uBasisMaske: basisMaske?.tex ?? this.weiss, uEbenenDeckkraft: e.deckkraft, uModus: modusNummer(e.modus),
      });
      jetzt = ziel;
    }
    return jetzt;
  }

  /** Die Ebene, auf die eine Schnittmaske sich bezieht; null, wenn sie unsichtbar ist oder fehlt. */
  private basisVon(id: string): { lage: EbenenLage; ziel: Ziel } | null {
    const l = this.lage.ebenen;
    for (let i = l.findIndex((e) => e.id === id) - 1; i >= 0; i--) {
      if (l[i].schnitt) continue;
      const ziel = this.ebenen.get(l[i].id);
      return ziel && l[i].sichtbar ? { lage: l[i], ziel } : null;
    }
    return null;
  }

  /** Bringt das Gesamtbild auf den Stand; true, wenn sich etwas geändert hat. */
  zusammensetzen(aktiv: string): boolean {
    if (this.puffer?.art === 'nass') this.puffer.nass.abgleichen();
    const r = this.schmutz.rechteck(this.breite, this.hoehe);
    if (!r) return false;
    this.schmutz.leeren();
    this.unterRechnen(aktiv);
    const ab = Math.max(0, this.lage.ebenen.findIndex((e) => e.id === aktiv));
    const ende = this.kette(this.lage.ebenen.slice(ab), this.unter, r);
    this.gl.kopieren(ende, r, this.gesamt, r.x, r.y);
    return true;
  }

  zeigen(a: Ansicht, dichte: number, tisch: string, zeit: number, mitAuswahl = true): void {
    const hoehe = this.gl.gl.drawingBufferHeight;
    const nachBlatt = umkehren(ansichtMatrix(a, dichte)) ?? EINHEIT;
    const t = rgbVon(tisch);
    this.gl.flaeche(this.programme.ansicht, null, undefined, {
      uBild: this.gesamt.tex, uAuswahl: this.auswahlZiel.tex, uMitAuswahl: this.mitAuswahl && mitAuswahl, uNachBlatt: nachBlatt, uGroesse: [this.breite, this.hoehe],
      uHoehe: hoehe, uZoom: a.zoom * dichte, uPixel: a.zoom * dichte >= MALEREI.ansicht.pixelAb, uTisch: [t.r, t.g, t.b], uZeit: zeit,
    });
  }

  // ---------- Lesen ----------

  /** Farbe des Gesamtbilds oder einer Ebene an einem Punkt; null, wo nichts ist. */
  farbeAn(x: number, y: number, ebene?: string): string | null {
    const [px, py] = [Math.floor(x), Math.floor(y)];
    const z = ebene ? this.ebenen.get(ebene) : this.gesamt;
    if (!z || px < 0 || py < 0 || px >= this.breite || py >= this.hoehe) return null;
    const [r, g, b, a] = this.gl.lesen(z, { x: px, y: py, b: 1, h: 1 });
    if (!a) return null;
    const teil = (w: number) => Math.min(255, Math.round((w * 255) / a)).toString(16).padStart(2, '0');
    return `#${teil(r)}${teil(g)}${teil(b)}`;
  }

  /** Deckt eine Ebene an allen diesen Punkten, soweit sie auf dem Blatt liegen? */
  decktAn(ebene: string, orte: readonly { x: number; y: number }[]): boolean {
    const z = this.ebenen.get(ebene);
    const innen = orte.map((p) => ({ x: Math.floor(p.x), y: Math.floor(p.y), b: 1, h: 1 })).filter((p) => p.x >= 0 && p.y >= 0 && p.x < this.breite && p.y < this.hoehe);
    return !!z && innen.length > 0 && innen.every((p) => this.gl.lesen(z, p)[3] > 230);
  }

  /** Verkleinertes Bild einer Ebene oder des Ganzen als RGBA (vormultipliziert). */
  vorschau(breite: number, hoehe: number, ebene?: string): Uint8Array {
    const quelle = ebene ? this.ebenen.get(ebene) : this.gesamt;
    if (!quelle) return new Uint8Array(breite * hoehe * 4);
    const z = this.gl.ziel(breite, hoehe, 'rgba8');
    this.gl.flaeche(this.programme.kopie, z, undefined, { uBild: quelle.tex, uAus: [0, 0, this.breite, this.hoehe], uZielGroesse: [breite, hoehe] });
    const aus = this.gl.lesen(z, { x: 0, y: 0, b: breite, h: hoehe });
    this.gl.freigeben(z);
    return aus;
  }

  /** Probe eines Pinsels als kleines Bild (RGBA, vormultipliziert); nasse Pinsel zeigen ihre Spitze wie trockene. */
  probe(pinsel: Pinsel, stempel: Float32Array, breite: number, hoehe: number): Uint8Array {
    const strich = this.gl.ziel(breite, hoehe, 'rgba16f');
    const leer = this.gl.ziel(breite, hoehe, 'rgba8');
    const aus = this.gl.ziel(breite, hoehe, 'rgba8');
    const zeigt = hatFarbe(pinsel) ? pinsel : { ...pinsel, wirkung: 'farbe' as const };
    const werte = { ...this.pinselWerte(zeigt), ...this.auftragWerte({ pinsel: zeigt, deckkraft: pinsel.deckkraft, alphaSperre: false }) };
    this.stempelZeichnen(strich, stempel, zeigt, werte);
    this.gl.flaeche(this.programme.auftragen, aus, undefined, { ...werte, uEbene: leer.tex, uStrich: strich.tex, uErsetzt: false, uAuswahl: this.weiss, uGroesse: [breite, hoehe] });
    const daten = this.gl.lesen(aus, { x: 0, y: 0, b: breite, h: hoehe });
    for (const z of [strich, leer, aus]) this.gl.freigeben(z);
    return daten;
  }

  /** Gibt den Grafikkontext frei; danach ist der Malkern nicht mehr zu benutzen. */
  beenden(): void {
    this.verwerfen();
    this.gl.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

// ---------- Matrizen (3 x 3, spaltenweise) ----------

export function umkehren(m: readonly number[]): number[] | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = f * g - d * i;
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((w) => w / det);
}

/** Vom Blatt zum Schirm, in Bildpunkten (`dichte` je CSS-Pixel). */
export function ansichtMatrix(a: Ansicht, dichte = 1): number[] {
  const z = a.zoom * dichte;
  const c = Math.cos(a.drehung) * z;
  const s = Math.sin(a.drehung) * z;
  const m = a.spiegel ? -1 : 1;
  return [c * m, s * m, 0, -s, c, 0, a.x * dichte, a.y * dichte, 1];
}

export const anwenden = (m: readonly number[], x: number, y: number): { x: number; y: number } => ({ x: m[0] * x + m[3] * y + m[6], y: m[1] * x + m[4] * y + m[7] });
