/**
 * Nasse und wischende Pinsel. Je Stempel nimmt der Pinsel Farbe auf und legt sie ab, der nächste Stempel
 * hängt also vom vorigen ab. Gerechnet wird in einem kleinen Fenster, das mit dem Pinsel wandert: Der Grafikchip eines
 * Tablets lädt und speichert je Wechsel das ganze Ziel, auf der vollen Leinwand wäre das viel zu langsam.
 */
import { istNass, type Pinsel, type Wirkung } from '../pinsel/modell';
import { MALEREI } from '../vorgaben';
import type { Gl, Programm, Werte, Ziel } from './programme';

const ART: Partial<Record<Wirkung, number>> = { schmieren: 0, abstumpfen: 1, nass: 1, weich: 2, verfluessigen: 3, klonen: 4 };
const W = MALEREI.stempel.werte;

export interface NassWerk {
  gl: Gl;
  fleck: Programm;
  ablegen: Programm;
  /** Zeichnet genau diesen Stempel; Programm und Mischung stehen schon. */
  stempelZeichnen: (stempel: Float32Array, i: number) => void;
}

export interface NassWahl {
  pinsel: Pinsel;
  alphaSperre: boolean;
  /** Auch aufnehmen, was darunter liegt (Zusammensetzung unter der Ebene). */
  unten: Ziel | null;
  /** Unveränderte Ebene, für den Klonstempel. */
  quelle: Ziel;
  versatz: readonly [number, number];
  /** Größter Stempel des Strichs; danach richtet sich der getragene Fleck, damit er beim Drücken nicht neu entsteht. */
  groessterRadius: number;
  /** Werte der Spitze, des Korns und der Auswahl für den Shader. */
  werte: Werte;
}

/** Was der Pinsel gerade trägt; bei Symmetrie hat jeder gespiegelte Strich seinen eigenen. */
interface Traeger {
  jetzt: Ziel;
  neu: Ziel;
  leer: boolean;
  weg: number;
}

export class NasserStrich {
  private fenster: Ziel | null = null;
  private lage = { x: 0, y: 0 };
  private geladen = false;
  private traeger: Traeger[] = [];

  constructor(private readonly werk: NassWerk, private readonly ebene: Ziel, private readonly wahl: NassWahl) {
    if (!istNass(wahl.pinsel)) throw new Error('trockener Pinsel');
  }

  /** Stempel in die Kopie der Ebene; `faden` unterscheidet gespiegelte Striche. */
  malen(stempel: Float32Array, faden = 0): void {
    const einfarbig = ART[this.wahl.pinsel.wirkung] === 1;
    for (let i = 0; i < stempel.length / W; i++) this.einer(stempel, i, faden, einfarbig);
  }

  /** Schreibt das Fenster in die Ebene zurück, damit die Ansicht den Stand sieht. */
  abgleichen(): void {
    if (this.fenster && this.geladen) {
      const n = this.fenster.breite;
      this.werk.gl.kopieren(this.fenster, { x: 0, y: 0, b: n, h: n }, this.ebene, this.lage.x, this.lage.y);
    }
  }

  beenden(): void {
    this.abgleichen();
    const { gl } = this.werk;
    gl.freigeben(this.fenster);
    for (const t of this.traeger) {
      gl.freigeben(t.jetzt);
      gl.freigeben(t.neu);
    }
    this.fenster = null;
    this.traeger = [];
  }

  private fensterFuer(x: number, y: number, r: number): Ziel {
    const gl = this.werk.gl;
    const noetig = r * 2 + 8;
    const seiten = MALEREI.nass.fenster;
    const seite = seiten.find((s) => s >= noetig * 1.35) ?? seiten[seiten.length - 1];
    let f = this.fenster;
    const passt = !!f && this.geladen && x - r - 2 >= this.lage.x && y - r - 2 >= this.lage.y && x + r + 2 <= this.lage.x + f.breite && y + r + 2 <= this.lage.y + f.breite;
    if (f && passt) return f;
    this.abgleichen();
    if (!f || f.breite < seite) {
      gl.freigeben(f);
      f = this.fenster = gl.ziel(seite, seite, 'rgba16f');
    }
    const n = f.breite;
    this.lage = { x: Math.round(x - n / 2), y: Math.round(y - n / 2) };
    gl.leeren(f);
    gl.kopieren(this.ebene, { ...this.lage, b: n, h: n }, f, 0, 0);
    this.geladen = true;
    return f;
  }

  private traegerFuer(faden: number, seite: number): Traeger {
    let t = this.traeger[faden];
    if (t && t.jetzt.breite >= seite) return t;
    const gl = this.werk.gl;
    if (t) {
      gl.freigeben(t.jetzt);
      gl.freigeben(t.neu);
    }
    // Größe auf eine Zweierpotenz: Der Druck ändert den Radius ständig, neue Texturen je Stempel wären teuer.
    const n = Math.min(MALEREI.nass.fleck, 2 ** Math.ceil(Math.log2(Math.max(1, seite))));
    t = this.traeger[faden] = { jetzt: gl.ziel(n, n, 'rgba16f'), neu: gl.ziel(n, n, 'rgba16f'), leer: true, weg: t?.weg ?? 0 };
    return t;
  }

  private einer(s: Float32Array, i: number, faden: number, einfarbig: boolean): void {
    const { gl, fleck, ablegen, stempelZeichnen } = this.werk;
    const { pinsel, werte, unten, quelle, versatz, alphaSperre } = this.wahl;
    const o = i * W;
    const [x, y, r] = [s[o], s[o + 1], s[o + 2]];
    const art = ART[pinsel.wirkung] ?? 0;
    const [dx, dy] = [s[o + 10], s[o + 11]];
    const spiel = art === 3 ? Math.hypot(dx, dy) : art === 2 ? r * 0.3 + 2 : 0;
    const f = this.fensterFuer(x, y, r + spiel);
    // Der Fleck liegt auf ganzen Pixeln, damit Mitgeführtes scharf bleibt.
    const teilung = Math.max(1, Math.ceil((2 * r + 4) / MALEREI.nass.fleck));
    const seite = einfarbig ? 1 : Math.min(MALEREI.nass.fleck, 2 ** Math.ceil(Math.log2((2 * Math.max(r, this.wahl.groessterRadius) + 4) / teilung)));
    const t = this.traegerFuer(faden, seite);
    const n = t.jetzt.breite;
    const ursprung: [number, number] = [Math.floor(x) - (n * teilung) / 2, Math.floor(y) - (n * teilung) / 2];
    const lage = [this.lage.x, this.lage.y, f.breite, f.hoehe];
    const aufnehmen = (halten: number) => {
      gl.flaeche(fleck, t.neu, { x: 0, y: 0, b: n, h: n }, {
        uArt: art, uFenster: f.tex, uFensterLage: lage, uAlt: t.jetzt.tex, uMitUnten: !!unten, uUnten: (unten ?? quelle).tex,
        uLeinwand: [this.ebene.breite, this.ebene.hoehe], uQuelle: quelle.tex, uVersatz: versatz, uUrsprung: ursprung, uTeilung: teilung,
        uMitte: [x, y], uRadius: r, uZug: halten, uStaerke: s[o + 5], uWeg: [dx, dy],
      });
      [t.jetzt, t.neu] = [t.neu, t.jetzt];
    };
    t.weg += Math.hypot(dx, dy);
    // Schmieren legt ab, was es vom vorigen Ort mitbringt; alles andere rechnet zuerst an Ort und Stelle.
    const schmieren = art === 0;
    // `zug` gilt je Radius Weg, unabhängig vom Abstand der Stempel.
    const zug = pinsel.zug ** Math.min(1, pinsel.abstand * 2);
    if (t.leer || !schmieren) aufnehmen(t.leer ? 0 : art === 1 ? zug : 0);
    const erster = t.leer;
    t.leer = false;
    if (!(schmieren && erster)) {
      const ladung = pinsel.wirkung === 'nass' ? pinsel.ladung * Math.exp((-t.weg * pinsel.verbrauch) / 400) : 0;
      const g = gl.gl;
      const w: Werte = {
        ...werte, uZiel: lage, uFleck: t.jetzt.tex, uEinfarbig: einfarbig, uUrsprung: ursprung, uTeilung: teilung, uFleckGroesse: [n, n],
        uLadung: ladung, uPigment: pinsel.pigment, uAlphaSperre: alphaSperre, uVollflaechig: art === 3,
      };
      gl.aufs(f);
      g.enable(g.BLEND);
      gl.benutzen(ablegen, { ...w, uDazu: false });
      if (alphaSperre) g.blendFuncSeparate(g.ZERO, g.ONE_MINUS_SRC_ALPHA, g.ZERO, g.ONE);
      else g.blendFunc(g.ZERO, g.ONE_MINUS_SRC_ALPHA);
      stempelZeichnen(s, i);
      gl.benutzen(ablegen, { uDazu: true });
      if (alphaSperre) g.blendFuncSeparate(g.DST_ALPHA, g.ONE, g.ZERO, g.ONE);
      else g.blendFunc(g.ONE, g.ONE);
      stempelZeichnen(s, i);
      g.disable(g.BLEND);
    }
    if (schmieren && !erster) aufnehmen(zug);
  }
}
