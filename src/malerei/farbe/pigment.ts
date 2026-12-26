/**
 * Farben mischen wie Pigmente: Blau und Gelb ergeben Grün statt Grau. Kubelka-Munk über die Bänder aus
 * `pigmentdaten.ts`. Was die Bänder nicht treffen, gleicht ein Rest aus, darum kommen beide Farben unvermischt genau
 * zurück. `PIGMENT_GLSL` rechnet im Grafikchip dasselbe; Vorgaben und Zahlen stehen nur hier.
 */
import { BAENDER, GRUNDFARBEN, NACH_LINEAR } from './pigmentdaten';
import { begrenzt, gamma, linear, type Rgb } from './umrechnen';

/** Dunkle Farben färben stärker; der Zuschlag hält helle Farben beim Mischen sichtbar. */
const FAERBUNG = { grund: 0.4, hell: 0.6 } as const;
/** Unter dieser Reflexion rechnet kein Band: Schwarz schluckte sonst jede andere Farbe. */
const DUNKELSTES = 0.03;

type Drei = [number, number, number];

/** Reflexion je Band zu linearen Anteilen: Weiß, dann Cyan/Magenta/Gelb, dann Rot/Grün/Blau. */
function reflexion([r, g, b]: Drei): number[] {
  const w = Math.min(r, g, b);
  const [cr, cg, cb] = [r - w, g - w, b - w];
  const cyan = Math.min(cg, cb);
  const magenta = Math.min(cr, cb);
  const gelb = Math.min(cr, cg);
  const rot = Math.max(0, Math.min(cr - cb, cr - cg));
  const gruen = Math.max(0, Math.min(cg - cb, cg - cr));
  const blau = Math.max(0, Math.min(cb - cg, cb - cr));
  const G = GRUNDFARBEN;
  return Array.from({ length: BAENDER }, (_, k) =>
    Math.max(DUNKELSTES, w * G.weiss[k] + cyan * G.cyan[k] + magenta * G.magenta[k] + gelb * G.gelb[k] + rot * G.rot[k] + gruen * G.gruen[k] + blau * G.blau[k]));
}

function zurueck(r: readonly number[]): Drei {
  const summe = (gewichte: readonly number[]) => gewichte.reduce((s, g, k) => s + g * r[k], 0);
  return [summe(NACH_LINEAR.rot), summe(NACH_LINEAR.gruen), summe(NACH_LINEAR.blau)];
}

const hell = ([r, g, b]: Drei) => FAERBUNG.grund + FAERBUNG.hell * (0.2126 * r + 0.7152 * g + 0.0722 * b);

/** Mischt `a` und `b`; `anteil` 0 ergibt `a`, 1 ergibt `b`. */
export function pigmentMischen(a: Rgb, b: Rgb, anteil: number): Rgb {
  const t = begrenzt(anteil);
  const la: Drei = [linear(a.r), linear(a.g), linear(a.b)];
  const lb: Drei = [linear(b.r), linear(b.g), linear(b.b)];
  const ra = reflexion(la);
  const rb = reflexion(lb);
  const ga = (1 - t) * hell(la);
  const gb = t * hell(lb);
  const c = gb / (ga + gb);
  const gemischt = ra.map((wa, k) => {
    const ks = ((1 - wa) ** 2 / (2 * wa)) * (1 - c) + ((1 - rb[k]) ** 2 / (2 * rb[k])) * c;
    return 1 / (1 + ks + Math.sqrt(ks * ks + 2 * ks));
  });
  const m = zurueck(gemischt);
  const za = zurueck(ra);
  const zb = zurueck(rb);
  const [r, g, bl] = m.map((w, i) => begrenzt(gamma(begrenzt(w + (la[i] - za[i]) * (1 - c) + (lb[i] - zb[i]) * c))));
  return { r, g, b: bl };
}

const vier = (w: readonly number[], ab: number) => `vec4(${w.slice(ab, ab + 4).map((x) => x.toFixed(5)).join(', ')})`;

/** GLSL-Fassung: `vec3 pigmentMischen(vec3 a, vec3 b, float t)` in sRGB. Je Farbe zwei vec4 für die acht Bänder. */
export const PIGMENT_GLSL = `
vec3 zuLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 zuGamma(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void reflexion(vec3 c, out vec4 u, out vec4 o) {
  float w = min(c.r, min(c.g, c.b));
  c -= w;
  float cy = min(c.g, c.b), ma = min(c.r, c.b), ge = min(c.r, c.g);
  float ro = max(0.0, min(c.r - c.b, c.r - c.g)), gr = max(0.0, min(c.g - c.b, c.g - c.r)), bl = max(0.0, min(c.b - c.g, c.b - c.r));
${(['u', 'o'] as const).map((n, i) => {
  const G = GRUNDFARBEN;
  const ab = i * 4;
  return `  ${n} = max(vec4(${DUNKELSTES}), w * ${vier(G.weiss, ab)} + cy * ${vier(G.cyan, ab)} + ma * ${vier(G.magenta, ab)} + ge * ${vier(G.gelb, ab)} + ro * ${vier(G.rot, ab)} + gr * ${vier(G.gruen, ab)} + bl * ${vier(G.blau, ab)});`;
}).join('\n')}
}
vec3 ausBaendern(vec4 u, vec4 o) {
  return vec3(
    dot(u, ${vier(NACH_LINEAR.rot, 0)}) + dot(o, ${vier(NACH_LINEAR.rot, 4)}),
    dot(u, ${vier(NACH_LINEAR.gruen, 0)}) + dot(o, ${vier(NACH_LINEAR.gruen, 4)}),
    dot(u, ${vier(NACH_LINEAR.blau, 0)}) + dot(o, ${vier(NACH_LINEAR.blau, 4)}));
}
vec4 ks(vec4 r) { return (1.0 - r) * (1.0 - r) / (2.0 * r); }
vec4 ausKs(vec4 k) { return 1.0 / (1.0 + k + sqrt(k * k + 2.0 * k)); }
vec3 pigmentMischen(vec3 a, vec3 b, float t) {
  vec3 la = zuLinear(a), lb = zuLinear(b);
  vec4 au, ao, bu, bo;
  reflexion(la, au, ao);
  reflexion(lb, bu, bo);
  const vec3 AUGE = vec3(0.2126, 0.7152, 0.0722);
  float ga = (1.0 - t) * (${FAERBUNG.grund.toFixed(3)} + ${FAERBUNG.hell.toFixed(3)} * dot(la, AUGE));
  float gb = t * (${FAERBUNG.grund.toFixed(3)} + ${FAERBUNG.hell.toFixed(3)} * dot(lb, AUGE));
  float c = gb / max(ga + gb, 1e-5);
  vec3 m = ausBaendern(ausKs(mix(ks(au), ks(bu), c)), ausKs(mix(ks(ao), ks(bo), c)));
  m += mix(la - ausBaendern(au, ao), lb - ausBaendern(bu, bo), c);
  return zuGamma(clamp(m, 0.0, 1.0));
}
`;
