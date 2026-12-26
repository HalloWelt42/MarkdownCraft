/**
 * Bilder und Schriften, die Objekte der Konstruktion brauchen. Sie liegen als Dateien im Ordner des Bilds und
 * wandern so mit ihm mit; ohne Netz fehlt nichts.
 */
import { neueKennung } from '../../handschrift/modell';
import type { Objekt, Schrifttext } from '../../malerei/konstruktion/modell';
import { APP_SCHRIFT_KENNUNGEN, familie, istAppSchrift, schriftAngabe } from '../../malerei/konstruktion/schrift';
import { MASS_SCHRIFTART } from '../../malerei/konstruktion/zeichnen';
import type { Bild, Schriftdatei } from '../../malerei/modell';
import { MALEREI } from '../../malerei/vorgaben';

interface Ablage {
  lesen(datei: string): Promise<Uint8Array | null>;
  /** Hat es geklappt? */
  schreiben(datei: string, daten: Uint8Array): Promise<boolean>;
}
/** Bytes der Dateien, auf die kopierte Objekte zeigen, für das Einfügen in ein anderes Bild. */
export type Beigaben = Map<string, Uint8Array>;

const alleObjekte = (l: readonly Objekt[]): Objekt[] => l.flatMap((o) => ('kinder' in o ? [o, ...alleObjekte(o.kinder)] : [o]));
export const bilderIn = (l: readonly Objekt[]): Set<string> => new Set(alleObjekte(l).flatMap((o) => (o.art === 'bild' ? [o.datei] : [])));
export const texteIn = (l: readonly Objekt[]): Schrifttext[] => alleObjekte(l).filter((o): o is Schrifttext => o.art === 'text');
const zeichnungen = (b: Bild): Objekt[] => b.ebenen.flatMap((e) => e.zeichnung ?? []);

const ART: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2' };
export const artVon = (datei: string): string => ART[datei.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';
export const SCHRIFT_ENDUNGEN = ['ttf', 'otf', 'woff', 'woff2'] as const;

/** Bytes als Datenadresse, für die Ausgabe in eine einzige Datei. */
export function datenAdresse(daten: Uint8Array, art: string): Promise<string> {
  return new Promise((ok, nein) => {
    const l = new FileReader();
    l.onload = () => ok(l.result as string);
    l.onerror = () => nein(l.error);
    l.readAsDataURL(new Blob([daten as BlobPart], { type: art }));
  });
}

export class Mittel {
  private readonly bilder = new Map<string, ImageBitmap>();
  /** Je Schriftschnitt einmal gefragt; `true`, sobald er bereitsteht. */
  private readonly schnitte = new Map<string, boolean>();
  private readonly gesichter = new Map<string, FontFace>();
  private readonly laufend = new Map<string, Promise<void>>();
  /** Fehlende Dateien und wann zuletzt danach gesehen wurde: Sie kommen oft erst mit dem nächsten Abgleich. */
  private readonly fehlend = new Map<string, number>();
  private beendet = false;

  /** `neu` meldet, dass sich etwas anders zeichnet als bisher. */
  constructor(private readonly ablage: Ablage, private readonly neu: () => void) {}

  bild(datei: string): ImageBitmap | undefined {
    return this.bilder.get(datei);
  }
  masse(datei: string): { breite: number; hoehe: number } | null {
    const b = this.bilder.get(datei);
    return b ? { breite: b.width, hoehe: b.height } : null;
  }

  /** Holt, was das Bild braucht und noch nicht da ist. Kehrt zurück, wenn alles Vorhandene bereitsteht. */
  async holen(b: Bild): Promise<void> {
    const objekte = zeichnungen(b);
    const warten: Promise<void>[] = [];
    if (objekte.length) warten.push(this.schnitt(`500 30px ${MASS_SCHRIFTART}`));
    for (const d of bilderIn(objekte)) if (!this.bilder.has(d)) warten.push(this.einmal(d, () => this.bildLaden(d)));
    for (const t of texteIn(objekte)) {
      const datei = b.schriften.find((s) => s.id === t.schrift);
      if (datei && !this.gesichter.has(datei.id)) warten.push(this.einmal(datei.datei, () => this.schriftLaden(datei)));
      else if (istAppSchrift(t.schrift)) warten.push(this.schnitt(schriftAngabe({ ...t, groesse: 30 })));
    }
    await Promise.all(warten);
  }
  private einmal(datei: string, tun: () => Promise<boolean>): Promise<void> {
    const da = this.laufend.get(datei);
    if (da) return da;
    if (Date.now() - (this.fehlend.get(datei) ?? 0) < MALEREI.mittel.nochmalMs) return Promise.resolve();
    const lauf = tun().catch(() => false).then((gut) => {
      this.laufend.delete(datei);
      if (this.beendet) return;
      if (gut) this.fehlend.delete(datei);
      else this.fehlend.set(datei, Date.now());
      if (gut) this.neu();
    });
    this.laufend.set(datei, lauf);
    return lauf;
  }
  /** Lädt alle Schnitte der App: Text misst sich erst richtig, wenn seine Schrift da ist. */
  async appSchriften(): Promise<void> {
    const satz = { groesse: 30 };
    await Promise.all(APP_SCHRIFT_KENNUNGEN.flatMap((schrift) => [false, true].flatMap((fett) => [false, true].map((kursiv) => this.schnitt(schriftAngabe({ ...satz, schrift, fett, kursiv }))))));
  }
  private async schnitt(angabe: string): Promise<void> {
    if (this.schnitte.has(angabe)) return;
    this.schnitte.set(angabe, false);
    const da = document.fonts.check(angabe);
    await document.fonts.load(angabe).catch(() => []);
    this.schnitte.set(angabe, true);
    if (!da && !this.beendet) this.neu();
  }

  private async bildLaden(datei: string, daten?: Uint8Array): Promise<boolean> {
    const d = daten ?? (await this.ablage.lesen(datei));
    if (!d) return false;
    const bild = await createImageBitmap(new Blob([d as BlobPart], { type: artVon(datei) }));
    if (this.beendet) {
      bild.close();
      return false;
    }
    this.bilder.set(datei, bild);
    return true;
  }
  private async schriftLaden(s: Schriftdatei, daten?: Uint8Array): Promise<boolean> {
    const d = daten ?? (await this.ablage.lesen(s.datei));
    if (!d) return false;
    const g = new FontFace(familie(s.id), d as BufferSource, { weight: '400' });
    await g.load();
    if (this.beendet) return false;
    document.fonts.add(g);
    this.gesichter.set(s.id, g);
    return true;
  }

  // ---------- Neues ----------

  /** Legt ein Bild im Ordner ab; größere als das größte Blatt werden verkleinert. Null, wenn es keins ist. */
  async bildDazu(datei: Blob): Promise<{ datei: string; breite: number; hoehe: number } | null> {
    let bild = await createImageBitmap(datei).catch(() => null);
    if (!bild) return null;
    let daten: Blob = datei;
    let endung = (Object.entries(ART).find(([, art]) => art === datei.type && art.startsWith('image/')) ?? [])[0];
    const k = Math.min(1, MALEREI.blatt.max / Math.max(bild.width, bild.height));
    if (k < 1 || !endung) {
      const c = document.createElement('canvas');
      [c.width, c.height] = [Math.round(bild.width * k), Math.round(bild.height * k)];
      const z = c.getContext('2d');
      if (!z) return null;
      z.imageSmoothingQuality = 'high';
      z.drawImage(bild, 0, 0, c.width, c.height);
      endung = datei.type === 'image/jpeg' ? 'jpg' : 'png';
      const klein = await new Promise<Blob | null>((ok) => c.toBlob(ok, ART[endung as string], 0.92));
      bild.close();
      c.width = c.height = 0;
      if (!klein) return null;
      daten = klein;
      bild = await createImageBitmap(klein);
    }
    const name = `${neueKennung('element')}.${endung}`;
    if (!(await this.ablage.schreiben(name, new Uint8Array(await daten.arrayBuffer())))) {
      bild.close();
      return null;
    }
    this.bilder.set(name, bild);
    return { datei: name, breite: bild.width, hoehe: bild.height };
  }
  /** Legt fertige Dateien ab, etwa aus einem SVG oder aus einem anderen Bild. */
  async ablegen(dateien: Beigaben): Promise<boolean> {
    for (const [name, daten] of dateien) {
      if (this.bilder.has(name)) continue;
      if (!(await this.ablage.schreiben(name, daten))) return false;
      if (name.startsWith('element-')) await this.bildLaden(name, daten).catch(() => false);
    }
    return true;
  }
  /** Nimmt eine Schriftdatei auf; null, wenn der Browser sie nicht lesen kann. */
  async schriftDazu(datei: File): Promise<Schriftdatei | null> {
    const endung = datei.name.split('.').pop()?.toLowerCase() ?? '';
    if (!(SCHRIFT_ENDUNGEN as readonly string[]).includes(endung)) return null;
    const daten = new Uint8Array(await datei.arrayBuffer());
    const id = neueKennung('schrift');
    const s: Schriftdatei = { id, name: datei.name.replace(/\.[^.]+$/, '').slice(0, 60), datei: `${id}.${endung}` };
    if (!(await this.schriftLaden(s, daten).catch(() => false))) return null;
    return (await this.ablage.schreiben(s.datei, daten)) ? s : null;
  }

  // ---------- Mitgeben ----------

  /** Dateien, die diese Objekte brauchen. */
  async beigaben(objekte: readonly Objekt[], schriften: readonly Schriftdatei[]): Promise<Beigaben> {
    const aus: Beigaben = new Map();
    const namen = [...bilderIn(objekte), ...schriftenIn(objekte, schriften).map((s) => s.datei)];
    for (const d of namen) {
      const daten = await this.ablage.lesen(d);
      if (daten) aus.set(d, daten);
    }
    return aus;
  }

  beenden(): void {
    this.beendet = true;
    for (const b of this.bilder.values()) b.close();
    for (const g of this.gesichter.values()) document.fonts.delete(g);
    this.bilder.clear();
    this.gesichter.clear();
  }
}
/** `@font-face`-Regeln für die Schriften dieser Texte, die Dateien stecken darin: So sieht ein SVG überall gleich aus. */
export async function schriftRegeln(objekte: readonly Objekt[], schriften: readonly Schriftdatei[], lesen: (datei: string) => Promise<Uint8Array | null>): Promise<string> {
  const aus: string[] = [];
  for (const s of schriftenIn(objekte, schriften)) {
    const d = await lesen(s.datei);
    if (d) aus.push(`@font-face{font-family:"${familie(s.id)}";src:url(${await datenAdresse(d, artVon(s.datei))})}`);
  }
  const texte = texteIn(objekte);
  const schnitte = new Set(texte.filter((t) => istAppSchrift(t.schrift)).map((t) => `${familie(t.schrift)}|${t.fett ? 700 : 400}|${t.kursiv ? 'italic' : 'normal'}`));
  if (alleObjekte(objekte).some((o) => o.art === 'mass')) schnitte.add('Barlow|500|normal');
  for (const blatt of document.styleSheets) {
    let regeln: CSSRuleList;
    try {
      regeln = blatt.cssRules;
    } catch {
      continue;
    }
    for (const r of regeln) {
      if (!(r instanceof CSSFontFaceRule)) continue;
      const wert = (n: string): string => r.style.getPropertyValue(n).replace(/["']/g, '').trim();
      const url = /url\(\s*["']?([^"')]+\.woff2[^"')]*|data:font\/woff2[^"')]+)["']?\s*\)/.exec(r.style.getPropertyValue('src'))?.[1];
      // Lateinisch reicht für fast alles; die übrigen Teile vervielfachten nur die Größe der Datei.
      if (!url || !schnitte.has(`${wert('font-family')}|${wert('font-weight')}|${wert('font-style') || 'normal'}`) || !/U\+0{0,4}-0{0,2}FF|U\+0-FF/i.test(r.style.getPropertyValue('unicode-range') || 'U+0-FF')) continue;
      const antwort = await fetch(new URL(url, blatt.href ?? location.href)).catch(() => null);
      if (antwort?.ok) aus.push(`@font-face{font-family:"${wert('font-family')}";font-weight:${wert('font-weight')};font-style:${wert('font-style') || 'normal'};src:url(${await datenAdresse(new Uint8Array(await antwort.arrayBuffer()), 'font/woff2')})}`);
    }
  }
  return aus.join('\n');
}
export const schriftenIn = (objekte: readonly Objekt[], schriften: readonly Schriftdatei[]): Schriftdatei[] => {
  const benutzt = new Set(texteIn(objekte).map((t) => t.schrift));
  return schriften.filter((s) => benutzt.has(s.id));
};
