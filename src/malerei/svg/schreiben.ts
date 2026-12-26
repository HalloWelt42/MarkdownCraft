/** Konstruktion als SVG. Formen bleiben Formen, Text bleibt Text, Schriften und Bilder stecken mit in der Datei. */
import { ellipsenTeil, pfadSchreiben } from '../konstruktion/kurve';
import type { Objekt, Schrifttext } from '../konstruktion/modell';
import { schluesselpunkte, verlaufIm } from '../konstruktion/geometrie';
import { familie, textBild } from '../konstruktion/schrift';
import { alsPfad, ausschnittVoll, ausschnittZuege, ecke, kappe, MASS_SCHRIFTART, muster, zeichneAlle, type Farbe, type Linienbild, type Masstext, type Stift } from '../konstruktion/zeichnen';

const z = (w: number): string => String(Number(w.toFixed(2)) + 0);
const fein = (w: number): string => String(Number(w.toPrecision(7)));
const sicher = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface SvgEbene {
  name: string;
  deckkraft: number;
  /** Name wie in CSS; fehlt er, gilt die normale Mischung. */
  mischung?: string;
  /** Entweder Objekte oder ein gemaltes Bild als Datenadresse. */
  objekte?: readonly Objekt[];
  bild?: string;
  /** Bild als Datenadresse, dessen Deckung sagt, wo die Ebene zu sehen ist. */
  maske?: string;
}
export interface SvgZutaten {
  text: Masstext;
  /** Datenadresse eines eingesetzten Bilds. */
  bild(datei: string): string | undefined;
  /** `@font-face`-Regeln der benutzten Schriften. */
  schriften?: string;
  hintergrund?: string;
  /** Pixel je Zoll. Damit steht die wirkliche Größe in Millimetern in der Datei. */
  dpi?: number;
}

export function svgSchreiben(ebenen: readonly SvgEbene[], breite: number, hoehe: number, zutaten: SvgZutaten): string {
  const aus: string[] = [];
  const defs: string[] = zutaten.schriften ? [`<style>${zutaten.schriften}</style>`] : [];
  let nr = 0;
  const farbwert = (f: Farbe): string => {
    const v = f.verlauf;
    if (!v) return f.farbe;
    const id = `verlauf${++nr}`;
    const stufen = v.stufen.map((s) => `<stop offset="${fein(s.t)}" stop-color="${s.farbe}"${s.deckung < 1 ? ` stop-opacity="${z(s.deckung)}"` : ''}/>`).join('');
    const ort = v.art === 'linear' ? 'x1="0" y1="0" x2="1" y2="0"' : `cx="0" cy="0" r="1"${v.fokus ? ` fx="${fein(v.fokus.x)}" fy="${fein(v.fokus.y)}"` : ''}`;
    defs.push(`<${v.art}Gradient id="${id}" gradientUnits="userSpaceOnUse" ${ort} gradientTransform="matrix(${v.m.map(fein).join(' ')})">${stufen}</${v.art}Gradient>`);
    return `url(#${id})`;
  };
  const fuellwerte = (f: Farbe | null, voll = false): string => (f ? ` fill="${farbwert(f)}"${f.deckung < 1 ? ` fill-opacity="${z(f.deckung)}"` : ''}${voll ? '' : ' fill-rule="evenodd"'}` : '');
  const linienwerte = (o: Linienbild, f: Farbe | null): string => {
    if (!f) return '';
    const d = muster(o);
    return ` stroke="${farbwert(f)}" stroke-width="${z(o.staerke)}"${f.deckung < 1 ? ` stroke-opacity="${z(f.deckung)}"` : ''}${d.length ? ` stroke-dasharray="${d.map(z).join(' ')}"` : ''}${kappe(o) === 'round' ? '' : ` stroke-linecap="${kappe(o)}"`}${ecke(o) === 'miter' ? '' : ` stroke-linejoin="${ecke(o)}"`}`;
  };
  const drehung = (o: { x: number; y: number; w: number }): string => (o.w ? ` transform="rotate(${z(o.w)} ${z(o.x)} ${z(o.y)})"` : '');

  function form(o: Objekt, fuellung: Farbe | null, linie: Farbe | null): boolean {
    const werte = (voll = true): string => fuellwerte(fuellung, voll) + ('staerke' in o ? linienwerte(o, linie) : '');
    // Ein Verlauf steht im Blatt; an einem gedrehten Element drehte er sich ein zweites Mal.
    const schief = 'w' in o && !!o.w && !!(fuellung?.verlauf || linie?.verlauf);
    switch (o.art) {
      case 'ellipse':
        if (schief) {
          const [c, s] = [Math.cos((o.w * Math.PI) / 180), Math.sin((o.w * Math.PI) / 180)];
          aus.push(`<path d="${pfadSchreiben([ellipsenTeil([c * o.rx, s * o.rx, -s * o.ry, c * o.ry, o.x, o.y])], 2)}"${werte()}/>`);
        } else aus.push(o.rx === o.ry ? `<circle cx="${z(o.x)}" cy="${z(o.y)}" r="${z(o.rx)}"${werte()}/>` : `<ellipse cx="${z(o.x)}" cy="${z(o.y)}" rx="${z(o.rx)}" ry="${z(o.ry)}"${drehung(o)}${werte()}/>`);
        return true;
      case 'rechteck':
        if (schief) return false;
        aus.push(`<rect x="${z(o.x - o.b / 2)}" y="${z(o.y - o.h / 2)}" width="${z(o.b)}" height="${z(o.h)}"${o.rundung ? ` rx="${z(Math.min(o.rundung, o.b / 2, o.h / 2))}"` : ''}${drehung(o)}${werte()}/>`);
        return true;
      case 'bogen': {
        if (o.weite >= 359.9) return false;
        const [a, b] = schluesselpunkte(o);
        aus.push(`<path d="M${z(a.x)} ${z(a.y)}A${z(o.r)} ${z(o.r)} 0 ${o.weite > 180 ? 1 : 0} 1 ${z(b.x)} ${z(b.y)}"${linienwerte(o, linie)}/>`);
        return true;
      }
      case 'kurve':
        aus.push(`<path d="${pfadSchreiben(o.teile, 2)}"${werte(o.voll)}/>`);
        return true;
      default: return false;
    }
  }
  function text(o: Schrifttext, fuellung: Farbe | null, linie: Farbe | null): void {
    const t = textBild(o);
    // Die Drehung am Element nähme den Verlauf mit, der aber im Blatt steht.
    const gerade = (f: Farbe | null): Farbe | null => (f?.verlauf && o.w ? { ...f, verlauf: verlaufIm(f.verlauf, o, o) } : f);
    const anker = ({ links: '', mitte: ' text-anchor="middle"', rechts: ' text-anchor="end"' } as const)[o.buendig];
    const [x, y] = [o.x + t.x, o.y + t.grund];
    const zeilen = t.zeilen.length === 1 ? sicher(t.zeilen[0]) : t.zeilen.map((w, i) => `<tspan x="${z(x)}" y="${z(y + i * t.hoehe)}">${sicher(w)}</tspan>`).join('');
    aus.push(`<text xml:space="preserve" x="${z(x)}" y="${z(y)}"${drehung(o)} font-family="${sicher(familie(o.schrift))}, sans-serif" font-size="${z(o.groesse)}"${o.fett ? ' font-weight="700"' : ''}${o.kursiv ? ' font-style="italic"' : ''}${anker}${fuellwerte(gerade(fuellung), true)}${linienwerte({ ...o, ecke: o.ecke ?? 'rund' }, gerade(linie))}>${zeilen}</text>`);
  }
  const stift: Stift = {
    form, text,
    flaeche: (zuege, f, voll) => void aus.push(`<path d="${zuege.map((x) => alsPfad(x.punkte, true)).join('')}"${fuellwerte(f, voll)}/>`),
    linie: (zuege, o, f) => void aus.push(`<path d="${zuege.map((x) => alsPfad(x.punkte, x.zu)).join('')}"${linienwerte(o, f)}/>`),
    beschriften: (inhalt, ort, winkel, groesse, farbe) => void aus.push(`<text transform="translate(${z(ort.x)} ${z(ort.y)}) rotate(${z((winkel * 180) / Math.PI)})" font-family="${MASS_SCHRIFTART}" font-weight="500" font-size="${z(groesse)}" text-anchor="middle" dominant-baseline="central" fill="${farbe}">${sicher(inhalt)}</text>`),
    bild(o, deckung) {
      const quelle = zutaten.bild(o.datei);
      if (!quelle) return;
      const lage = `translate(${z(o.x)} ${z(o.y)})${o.w ? ` rotate(${z(o.w)})` : ''}${o.spiegel ? ' scale(1 -1)' : ''}`;
      aus.push(`<image transform="${lage}" x="${z(-o.b / 2)}" y="${z(-o.h / 2)}" width="${z(o.b)}" height="${z(o.h)}" preserveAspectRatio="none"${deckung < 1 ? ` opacity="${z(deckung)}"` : ''} href="${quelle}"/>`);
    },
    gemeinsam(_o, deckung, ausschnitt, innen) {
      let schnitt = '';
      if (ausschnitt) {
        const id = `ausschnitt${++nr}`;
        defs.push(`<clipPath id="${id}"><path d="${ausschnittZuege(ausschnitt).map((x) => alsPfad(x.punkte, true)).join('')}"${ausschnittVoll(ausschnitt) ? '' : ' clip-rule="evenodd"'}/></clipPath>`);
        schnitt = ` clip-path="url(#${id})"`;
      }
      aus.push(`<g${deckung < 1 ? ` opacity="${z(deckung)}"` : ''}${schnitt}>`);
      innen();
      aus.push('</g>');
    },
  };
  for (const e of ebenen) {
    const maske = e.maske ? `maske${++nr}` : '';
    if (maske) defs.push(`<mask id="${maske}" maskUnits="userSpaceOnUse" x="0" y="0" width="${breite}" height="${hoehe}"><image width="${breite}" height="${hoehe}" href="${e.maske}"/></mask>`);
    aus.push(`<g id="${sicher(e.name)}"${maske ? ` mask="url(#${maske})"` : ''}${e.deckkraft < 1 ? ` opacity="${z(e.deckkraft)}"` : ''}${e.mischung ? ` style="mix-blend-mode:${e.mischung}"` : ''}>`);
    if (e.bild) aus.push(`<image width="${breite}" height="${hoehe}" href="${e.bild}"/>`);
    if (e.objekte) zeichneAlle(stift, e.objekte, zutaten.text);
    aus.push('</g>');
  }
  const grund = zutaten.hintergrund ? `<rect width="${breite}" height="${hoehe}" fill="${zutaten.hintergrund}"/>\n` : '';
  const { dpi } = zutaten;
  const seite = (px: number): string => (dpi ? `${z((px / dpi) * 25.4)}mm` : String(px));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${breite} ${hoehe}" width="${seite(breite)}" height="${seite(hoehe)}" fill="none" stroke-linecap="round" stroke-miterlimit="8">\n${defs.length ? `<defs>${defs.join('\n')}</defs>\n` : ''}${grund}${aus.join('\n')}\n</svg>\n`;
}
