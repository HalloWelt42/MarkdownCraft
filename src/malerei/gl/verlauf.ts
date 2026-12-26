/**
 * Rückgängig und Wiederholen. Ein Schritt weiß, wie er sich umkehrt; ein Malschritt hält nur die berührten
 * Kacheln einer Ebene im Zustand der anderen Seite. Über dem Budget wandern ältere Kacheln gepackt in den
 * Arbeitsspeicher, erst danach fallen die ältesten Schritte weg.
 */
import { deflateSync, inflateSync } from 'fflate';
import { MALEREI } from '../vorgaben';
import type { Gl, Rechteck, Ziel } from './programme';

export interface Schritt {
  /** Kehrt den Schritt um; zweimal aufgerufen steht wieder alles wie vorher. */
  tauschen(): void;
  grafikBytes(): number;
  bytes(): number;
  /** Packt ein Stück aus dem Grafikspeicher weg; false, wenn nichts mehr zu packen ist. */
  packen(): boolean;
  verwerfen(): void;
  /** Ebenen, deren Pixel der Schritt ändert. */
  ebenen?: readonly string[];
}

/** Schritt ohne eigene Bilddaten (Reihenfolge, Deckkraft, neue Ebene). */
export function einfacherSchritt(vor: () => void, zurueck: () => void): Schritt {
  let getan = true;
  return {
    tauschen: () => {
      if (getan) zurueck();
      else vor();
      getan = !getan;
    },
    grafikBytes: () => 0,
    bytes: () => 0,
    packen: () => false,
    verwerfen: () => {},
  };
}

/** Mehrere Schritte als einer; zurück laufen sie in umgekehrter Reihenfolge. */
export function gemeinsamerSchritt(teile: Schritt[]): Schritt {
  let getan = true;
  return {
    tauschen: () => {
      for (const t of getan ? [...teile].reverse() : teile) t.tauschen();
      getan = !getan;
    },
    grafikBytes: () => teile.reduce((s, t) => s + t.grafikBytes(), 0),
    bytes: () => teile.reduce((s, t) => s + t.bytes(), 0),
    packen: () => teile.some((t) => t.packen()),
    verwerfen: () => teile.forEach((t) => t.verwerfen()),
  };
}

interface Kachel {
  r: Rechteck;
  ziel: Ziel | null;
  gepackt: Uint8Array | null;
}

export class KachelSchritt implements Schritt {
  private kacheln: Kachel[];

  /** Sichert `rechtecke` der Ebene, bevor sie sich ändert. */
  constructor(private readonly gl: Gl, private readonly ebene: () => Ziel | undefined, rechtecke: readonly Rechteck[], private readonly geaendert: (r: Rechteck) => void) {
    const quelle = ebene();
    this.kacheln = quelle ? rechtecke.map((r) => ({ r, ziel: this.abzug(quelle, r), gepackt: null })) : [];
  }

  private abzug(quelle: Ziel, r: Rechteck): Ziel {
    const z = this.gl.ziel(r.b, r.h, 'rgba8');
    this.gl.kopieren(quelle, r, z, 0, 0);
    return z;
  }

  tauschen(): void {
    const ebene = this.ebene();
    if (!ebene) return;
    for (const k of this.kacheln) {
      const jetzt = this.abzug(ebene, k.r);
      if (k.gepackt) this.gl.schreiben(ebene, k.r, inflateSync(k.gepackt));
      else if (k.ziel) this.gl.kopieren(k.ziel, { x: 0, y: 0, b: k.r.b, h: k.r.h }, ebene, k.r.x, k.r.y);
      this.gl.freigeben(k.ziel);
      k.ziel = jetzt;
      k.gepackt = null;
      this.geaendert(k.r);
    }
  }

  grafikBytes(): number {
    return this.kacheln.reduce((s, k) => s + (k.ziel?.bytes ?? 0), 0);
  }
  bytes(): number {
    return this.kacheln.reduce((s, k) => s + (k.gepackt?.byteLength ?? 0), 0);
  }
  packen(): boolean {
    const k = this.kacheln.find((x) => x.ziel);
    if (!k?.ziel) return false;
    k.gepackt = deflateSync(this.gl.lesen(k.ziel, { x: 0, y: 0, b: k.r.b, h: k.r.h }), { level: 1 });
    this.gl.freigeben(k.ziel);
    k.ziel = null;
    return true;
  }
  verwerfen(): void {
    for (const k of this.kacheln) this.gl.freigeben(k.ziel);
    this.kacheln = [];
  }
}

/**
 * Eine Ebene, die entsteht oder verschwindet. Solange sie nicht im Blatt ist, hält der Schritt ihre Pixel, über dem
 * Budget gepackt im Arbeitsspeicher.
 */
export class EbenenSchritt implements Schritt {
  private gepackt: Uint8Array | null = null;

  /** `draussen` ist die Textur, wenn die Ebene gerade nicht im Blatt ist, sonst null. */
  constructor(private readonly gl: Gl, private readonly masse: { breite: number; hoehe: number }, private draussen: Ziel | null,
    private readonly herein: (z: Ziel) => void, private readonly hinaus: () => Ziel | undefined) {}

  tauschen(): void {
    if (!this.draussen && !this.gepackt) {
      this.draussen = this.hinaus() ?? null;
      return;
    }
    const z = this.draussen ?? this.gl.ziel(this.masse.breite, this.masse.hoehe, 'rgba8');
    if (this.gepackt) this.gl.schreiben(z, this.ganz, inflateSync(this.gepackt));
    this.draussen = null;
    this.gepackt = null;
    this.herein(z);
  }
  private get ganz(): Rechteck {
    return { x: 0, y: 0, b: this.masse.breite, h: this.masse.hoehe };
  }
  grafikBytes(): number {
    return this.draussen?.bytes ?? 0;
  }
  bytes(): number {
    return this.gepackt?.byteLength ?? 0;
  }
  packen(): boolean {
    if (!this.draussen) return false;
    this.gepackt = deflateSync(this.gl.lesen(this.draussen, this.ganz), { level: 1 });
    this.gl.freigeben(this.draussen);
    this.draussen = null;
    return true;
  }
  verwerfen(): void {
    this.gl.freigeben(this.draussen);
    this.draussen = null;
    this.gepackt = null;
  }
}

/** Eine Auswahl ersetzt eine andere (null: keine). Die andere Seite liegt gepackt im Arbeitsspeicher. */
export class AuswahlSchritt implements Schritt {
  private andere: Uint8Array | null;

  constructor(vorher: Uint8Array | null, private readonly lesen: () => Uint8Array | null, private readonly setzen: (m: Uint8Array | null) => void) {
    this.andere = AuswahlSchritt.gepackt(vorher);
  }
  private static gepackt(m: Uint8Array | null): Uint8Array | null {
    return m && deflateSync(m, { level: 1 });
  }
  tauschen(): void {
    const jetzt = AuswahlSchritt.gepackt(this.lesen());
    this.setzen(this.andere && inflateSync(this.andere));
    this.andere = jetzt;
  }
  grafikBytes(): number {
    return 0;
  }
  bytes(): number {
    return this.andere?.byteLength ?? 0;
  }
  packen(): boolean {
    return false;
  }
  verwerfen(): void {
    this.andere = null;
  }
}

export class Verlauf {
  private zurueckListe: Schritt[] = [];
  private vorListe: Schritt[] = [];

  constructor(private readonly gemeldet: () => void) {}

  get kannZurueck(): boolean {
    return this.zurueckListe.length > 0;
  }
  get kannVor(): boolean {
    return this.vorListe.length > 0;
  }

  dazu(s: Schritt): void {
    this.zurueckListe.push(s);
    for (const v of this.vorListe) v.verwerfen();
    this.vorListe = [];
    while (this.zurueckListe.length > MALEREI.speicher.schritte) this.zurueckListe.shift()?.verwerfen();
    this.gemeldet();
  }

  zurueck(): boolean {
    const s = this.zurueckListe.pop();
    if (!s) return false;
    s.tauschen();
    this.vorListe.push(s);
    this.gemeldet();
    return true;
  }

  /** Der oberste Schritt, um ihn später wiederzuerkennen (`verwerfen`). */
  get oberster(): Schritt | undefined {
    return this.zurueckListe.at(-1);
  }
  /** Nimmt den obersten Schritt zurück, ohne dass Wiederholen ihn anbietet: Er war nie gemeint. */
  verwerfen(): void {
    const s = this.zurueckListe.pop();
    s?.tauschen();
    s?.verwerfen();
    this.gemeldet();
  }

  vor(): boolean {
    const s = this.vorListe.pop();
    if (!s) return false;
    s.tauschen();
    this.zurueckListe.push(s);
    this.gemeldet();
    return true;
  }

  /** Ein Stück Aufräumen; true, solange noch etwas über dem Budget liegt. */
  aufraeumen(): boolean {
    const alle = [...this.zurueckListe, ...this.vorListe];
    const summe = (f: (s: Schritt) => number) => alle.reduce((n, s) => n + f(s), 0);
    if (summe((s) => s.grafikBytes()) > MALEREI.speicher.verlaufGrafikBytes && alle.some((s) => s.packen())) return true;
    if (this.zurueckListe.length > 1 && summe((s) => s.bytes()) > MALEREI.speicher.verlaufBytes) {
      this.zurueckListe.shift()?.verwerfen();
      this.gemeldet();
      return true;
    }
    return false;
  }

  /**
   * Diese Ebenen hat ein anderes Gerät geändert: Schritte an ihnen passen nicht mehr. Mit ihnen fallen die Schritte weg,
   * die davor an denselben Ebenen lagen; alles andere lässt sich weiter zurücknehmen.
   */
  vergessen(ebenen: Iterable<string>): void {
    const kuerzen = (liste: Schritt[]): Schritt[] => {
      const betroffen = new Set(ebenen);
      const bleibt: Schritt[] = [];
      for (const s of [...liste].reverse()) {
        if (!s.ebenen?.some((id) => betroffen.has(id))) bleibt.unshift(s);
        else {
          for (const id of s.ebenen) betroffen.add(id);
          s.verwerfen();
        }
      }
      return bleibt;
    };
    this.zurueckListe = kuerzen(this.zurueckListe);
    this.vorListe = kuerzen(this.vorListe);
    this.gemeldet();
  }

  leeren(): void {
    for (const s of [...this.zurueckListe, ...this.vorListe]) s.verwerfen();
    this.zurueckListe = [];
    this.vorListe = [];
    this.gemeldet();
  }
}
