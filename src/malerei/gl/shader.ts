/**
 * Shader der Malerei. Alle Flächen liegen mit der ersten Zeile oben, nur die Ansicht dreht für den Schirm um.
 * Farben sind sRGB und vormultipliziert.
 */
import { PIGMENT_GLSL } from '../farbe/pigment';
import { MALEREI } from '../vorgaben';

const KOPF = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

export const FLAECHE_V = `${KOPF}
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

/** Ein Stempel je Instanz; uZiel ist die Lage des Ziels auf der Leinwand (x, y, Breite, Höhe). */
export const STEMPEL_V = `${KOPF}
layout(location = 0) in vec4 a0;
layout(location = 1) in vec4 a1;
layout(location = 2) in vec4 a2;
uniform vec4 uZiel;
out vec2 vUv;
out vec2 vOrt;
flat out vec2 vHalb;
flat out vec3 vFarbe;
flat out float vDeckung;
flat out float vZufall;
void main() {
  vec2 ecke = vec2((gl_VertexID & 1) == 0 ? -1.0 : 1.0, (gl_VertexID & 2) == 0 ? -1.0 : 1.0);
  vHalb = vec2(a0.z, max(a0.z * a1.x, 0.5));
  vec2 lokal = ecke * (vHalb + 1.0);
  vUv = lokal / vHalb;
  float c = cos(a0.w), s = sin(a0.w);
  vOrt = a0.xy + vec2(c * lokal.x - s * lokal.y, s * lokal.x + c * lokal.y);
  vFarbe = vec3(a1.zw, a2.x);
  vDeckung = a1.y;
  vZufall = a2.y;
  gl_Position = vec4((vOrt - uZiel.xy) / uZiel.zw * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Deckung eines Stempels an einer Stelle: Spitze mal Korn. */
const MASKE = `
in vec2 vUv;
in vec2 vOrt;
flat in vec2 vHalb;
flat in vec3 vFarbe;
flat in float vDeckung;
flat in float vZufall;
uniform sampler2D uSpitze;
uniform int uForm; // 0 Bild, 1 rund, 2 flach mit runden Ecken
uniform float uHaerte;
uniform sampler2D uKorn;
uniform float uKornTiefe;
uniform float uKornMass;
uniform float uKornKontrast;
uniform bool uKornMit;
uniform float uVoll;
float maske() {
  float m;
  if (uForm > 0) {
    vec2 q = abs(vUv);
    float d = uForm == 1 ? length(q) : pow(pow(q.x, 6.0) + pow(q.y, 6.0), 1.0 / 6.0);
    // Ein Bildpunkt, gemessen quer zum Rand: Auch ganz flache Spitzen bekommen so eine scharfe, glatte Kante.
    vec2 quer = uForm == 1 ? q : pow(q, vec2(5.0));
    float px = length(quer / vHalb) / max(uForm == 1 ? d : pow(max(d, 1e-3), 5.0), 1e-4);
    m = 1.0 - smoothstep(min(uHaerte, 1.0 - px), 1.0 + px * 0.5, d);
  } else {
    if (max(abs(vUv.x), abs(vUv.y)) > 1.0) return 0.0;
    m = texture(uSpitze, vUv * 0.5 + 0.5).r;
    m = mix(m, smoothstep(0.15, 0.7, m), uHaerte);
  }
  if (uKornTiefe > 0.0) {
    vec2 g = uKornMit ? vUv * vHalb / (${MALEREI.textur.korn}.0 * uKornMass) + vZufall * vec2(13.17, 7.73) : vOrt / (${MALEREI.textur.korn}.0 * uKornMass);
    float k = texture(uKorn, g).r;
    float s = mix(0.8, 0.32, clamp(vDeckung / uVoll, 0.0, 1.0));
    float w = mix(0.4, 0.03, uKornKontrast);
    m *= mix(1.0, smoothstep(s - w, s + w, k), uKornTiefe);
  }
  return m;
}
`;

/** Trockener Stempel in den Strichpuffer. */
export const STEMPEL_F = `${KOPF}${MASKE}
out vec4 aus;
void main() {
  float a = maske() * vDeckung;
  if (a <= 0.0) discard;
  aus = vec4(vFarbe * a, a);
}`;

const AUSWAHL = `
uniform sampler2D uAuswahl;
uniform vec2 uGroesse;
float auswahl(vec2 ort) { return texture(uAuswahl, ort / uGroesse).r; }
`;

/** Wie der Strichpuffer auf die Ebene kommt: Deckkraft, Nasskante, Pigmente, Alphasperre, Auswahl. */
const AUFTRAG = `${PIGMENT_GLSL}${AUSWAHL}
uniform float uDeckkraft;
uniform float uNasskante;
uniform bool uPigment;
uniform bool uRadieren;
uniform bool uAlphaSperre;
uniform bool uDahinter;
vec4 auftrag(vec4 l, vec4 s, vec2 ort) {
  float a = clamp(s.a, 0.0, 1.0);
  if (a <= 0.0) return l;
  vec3 c = clamp(s.rgb / s.a, 0.0, 1.0);
  if (uNasskante > 0.0) {
    float rand = (a - 0.42) / 0.2;
    a = mix(a, a * 0.5 + 0.55 * exp(-rand * rand) * smoothstep(0.0, 0.2, a), uNasskante);
  }
  a = clamp(a * uDeckkraft * auswahl(ort), 0.0, 1.0);
  if (a <= 0.0) return l;
  if (uRadieren) return uAlphaSperre ? l : l * (1.0 - a);
  if (uDahinter) return l + vec4(c, 1.0) * a * (1.0 - l.a);
  vec3 grund = l.a > 0.0 ? clamp(l.rgb / l.a, 0.0, 1.0) : c;
  float neu = uAlphaSperre ? l.a : a + l.a * (1.0 - a);
  if (neu <= 0.0) return vec4(0.0);
  float t = uAlphaSperre ? a : a / neu;
  return vec4((uPigment && l.a > 0.0 ? pigmentMischen(grund, c, t) : mix(grund, c, t)) * neu, neu);
}
`;

const KOERNUNG = `
float zufallAn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec4 gestuft(vec4 c, vec2 p) {
  if (c.a <= 0.0) return vec4(0.0);
  float n = (zufallAn(p) - 0.5) / 255.0;
  float a = clamp(c.a >= 1.0 ? 1.0 : c.a + n, 0.0, 1.0);
  return vec4(clamp(c.rgb + n, vec3(0.0), vec3(a)), a);
}
`;

/** Strich auf die Ebene, Ergebnis mit 8 Bit und feiner Körnung gegen Stufen. */
export const AUFTRAGEN_F = `${KOPF}${AUFTRAG}${KOERNUNG}
uniform sampler2D uEbene;
uniform sampler2D uStrich;
uniform bool uErsetzt;
out vec4 aus;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 l = texelFetch(uEbene, p, 0);
  vec4 s = texelFetch(uStrich, p, 0);
  if (uErsetzt) { aus = gestuft(s, gl_FragCoord.xy); return; }
  aus = s.a > 0.0 ? gestuft(auftrag(l, s, gl_FragCoord.xy), gl_FragCoord.xy) : l;
}`;

const MODI = `
float hell(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
vec3 kappen(vec3 c) {
  float l = hell(c), n = min(c.r, min(c.g, c.b)), x = max(c.r, max(c.g, c.b));
  if (n < 0.0) c = l + (c - l) * l / (l - n);
  if (x > 1.0) c = l + (c - l) * (1.0 - l) / (x - l);
  return c;
}
vec3 mitHell(vec3 c, float l) { return kappen(c + l - hell(c)); }
float satt(vec3 c) { return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); }
vec3 mitSatt(vec3 c, float s) {
  float n = min(c.r, min(c.g, c.b)), x = max(c.r, max(c.g, c.b));
  return x > n ? (c - n) * s / (x - n) : vec3(0.0);
}
vec3 hart(vec3 u, vec3 o) { return mix(2.0 * u * o, 1.0 - 2.0 * (1.0 - u) * (1.0 - o), step(0.5, o)); }
vec3 modus(vec3 u, vec3 o, int m) {
  if (m == 1) return u * o;
  if (m == 2) return u + o - u * o;
  if (m == 3) return hart(o, u);
  if (m == 4) {
    vec3 d = mix(((16.0 * u - 12.0) * u + 4.0) * u, sqrt(u), step(0.25, u));
    return mix(u - (1.0 - 2.0 * o) * u * (1.0 - u), u + (2.0 * o - 1.0) * (d - u), step(0.5, o));
  }
  if (m == 5) return hart(u, o);
  if (m == 6) return min(u, o);
  if (m == 7) return max(u, o);
  if (m == 8) return mix(min(vec3(1.0), u / max(1.0 - o, 1e-4)), vec3(0.0), step(u, vec3(0.0)));
  if (m == 9) return mix(1.0 - min(vec3(1.0), (1.0 - u) / max(o, 1e-4)), vec3(1.0), step(vec3(1.0), u));
  if (m == 10) return min(u + o, 1.0);
  if (m == 11) return abs(u - o);
  if (m == 12) return u + o - 2.0 * u * o;
  if (m == 13) return mitHell(mitSatt(o, satt(u)), hell(u));
  if (m == 14) return mitHell(mitSatt(u, satt(o)), hell(u));
  if (m == 15) return mitHell(o, hell(u));
  if (m == 16) return mitHell(u, hell(o));
  return o;
}
vec4 mischen(vec4 u, vec4 o, int m) {
  if (m == 0 || o.a <= 0.0 || u.a <= 0.0) return o + u * (1.0 - o.a);
  vec3 cu = clamp(u.rgb / u.a, 0.0, 1.0), co = clamp(o.rgb / o.a, 0.0, 1.0);
  return vec4(o.a * (1.0 - u.a) * co + o.a * u.a * modus(cu, co, m) + (1.0 - o.a) * u.rgb, o.a + u.a * (1.0 - o.a));
}
`;

/** Eine Ebene (mit laufendem Strich) auf das, was darunter liegt. */
export const EBENE_F = `${KOPF}${AUFTRAG}${MODI}
uniform sampler2D uUnten;
uniform sampler2D uEbene;
uniform sampler2D uStrich;
uniform sampler2D uBasis;
uniform sampler2D uMaske;
uniform sampler2D uBasisMaske;
uniform int uMaskeArt; // wie uArt, unter 0 ohne Maske
uniform int uArt; // 0 nur die Ebene, 1 Strich darauf, 2 der Puffer ersetzt die Ebene
uniform float uSchnitt; // Deckkraft der Basis bei einer Schnittmaske, sonst unter 0
uniform float uEbenenDeckkraft;
uniform int uModus;
out vec4 aus;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 u = texelFetch(uUnten, p, 0);
  vec4 l = uArt == 2 ? texelFetch(uStrich, p, 0) : texelFetch(uEbene, p, 0);
  if (uArt == 1) l = auftrag(l, texelFetch(uStrich, p, 0), gl_FragCoord.xy);
  l *= uEbenenDeckkraft;
  if (uMaskeArt >= 0) {
    vec4 m = uMaskeArt == 2 ? texelFetch(uStrich, p, 0) : texelFetch(uMaske, p, 0);
    if (uMaskeArt == 1) m = auftrag(m, texelFetch(uStrich, p, 0), gl_FragCoord.xy);
    l *= m.a;
  }
  // Ohne Maske ist uBasisMaske ein einziger weißer Punkt.
  if (uSchnitt >= 0.0) l *= texelFetch(uBasis, p, 0).a * uSchnitt * texture(uBasisMaske, gl_FragCoord.xy / vec2(textureSize(uBasis, 0))).a;
  aus = mischen(u, l, uModus);
}`;

/** Hintergrund mit Papierstruktur. */
export const PAPIER_F = `${KOPF}
uniform vec4 uFarbe;
uniform sampler2D uKorn;
uniform float uStaerke;
out vec4 aus;
void main() {
  float k = texture(uKorn, gl_FragCoord.xy / ${MALEREI.textur.korn}.0).r;
  aus = vec4(uFarbe.rgb * (1.0 - uStaerke * 0.35 * (1.0 - k)), 1.0) * uFarbe.a;
}`;

export const KOPIE_F = `${KOPF}
uniform sampler2D uBild;
uniform vec4 uAus; // Ausschnitt der Quelle: x, y, Breite, Höhe in Pixeln
uniform vec2 uZielGroesse;
out vec4 aus;
void main() {
  // Vier mal vier Proben je Zielpixel: verkleinert ohne Flimmern.
  vec2 schritt = uAus.zw / uZielGroesse;
  vec2 ort = uAus.xy + floor(gl_FragCoord.xy) * schritt;
  vec2 groesse = vec2(textureSize(uBild, 0));
  vec4 s = vec4(0.0);
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) s += texture(uBild, (ort + (vec2(x, y) + 0.5) * 0.25 * schritt) / groesse);
  aus = s / 16.0;
}`;

/** Ansicht: Blatt auf dem Tisch, gedreht und vergrößert, mit Schachbrett, Rand und schraffierter Nicht-Auswahl. */
export const ANSICHT_F = `${KOPF}
uniform sampler2D uBild;
uniform sampler2D uAuswahl;
uniform bool uMitAuswahl;
uniform mat3 uNachBlatt;
uniform vec2 uGroesse;
uniform float uHoehe;
uniform float uZoom;
uniform bool uPixel;
uniform vec3 uTisch;
uniform float uZeit;
out vec4 aus;
void main() {
  vec2 schirm = vec2(gl_FragCoord.x, uHoehe - gl_FragCoord.y);
  vec2 p = (uNachBlatt * vec3(schirm, 1.0)).xy;
  vec2 rand = max(-p, p - uGroesse);
  float ausserhalb = max(rand.x, rand.y) * uZoom;
  if (ausserhalb > 0.0) {
    float schatten = 0.16 * exp(-ausserhalb * 0.09);
    aus = vec4(uTisch * (1.0 - schatten), 1.0);
    return;
  }
  vec4 c;
  if (uPixel) {
    c = texelFetch(uBild, ivec2(clamp(p, vec2(0.0), uGroesse - 1.0)), 0);
  } else if (uZoom < 0.75) {
    vec2 dx = (uNachBlatt * vec3(1.0, 0.0, 0.0)).xy * 0.25, dy = (uNachBlatt * vec3(0.0, 1.0, 0.0)).xy * 0.25;
    c = 0.25 * (texture(uBild, (p + dx + dy) / uGroesse) + texture(uBild, (p - dx + dy) / uGroesse) + texture(uBild, (p + dx - dy) / uGroesse) + texture(uBild, (p - dx - dy) / uGroesse));
  } else {
    c = texture(uBild, p / uGroesse);
  }
  vec2 feld = floor(schirm / 16.0);
  vec3 grund = vec3(mod(feld.x + feld.y, 2.0) < 1.0 ? 1.0 : 0.86);
  vec3 f = c.rgb + grund * (1.0 - c.a);
  if (uMitAuswahl) {
    float w = texture(uAuswahl, p / uGroesse).r;
    float streifen = smoothstep(0.35, 0.65, abs(fract((schirm.x + schirm.y + uZeit) / 18.0) - 0.5) * 2.0);
    f = mix(f, mix(f, mix(vec3(0.35), vec3(0.75), streifen), 0.32), 1.0 - w);
  }
  aus = vec4(f, 1.0);
}`;

// ---------- Nasser Pinsel ----------

/** Der getragene Fleck: neu von der Leinwand aufnehmen. uArt: 0 schmieren, 1 Durchschnitt, 2 weich, 3 schieben, 4 klonen. */
export const FLECK_F = `${KOPF}
uniform int uArt;
uniform sampler2D uFenster;
uniform vec4 uFensterLage;
uniform sampler2D uAlt;
uniform sampler2D uUnten;
uniform bool uMitUnten;
uniform vec2 uLeinwand;
uniform sampler2D uQuelle;
uniform vec2 uVersatz;
uniform vec2 uUrsprung; // Leinwandpunkt des ersten Pixels im Fleck
uniform float uTeilung; // Leinwandpixel je Pixel im Fleck
uniform vec2 uMitte;
uniform float uRadius;
uniform float uZug;
uniform float uStaerke;
uniform vec2 uWeg;
out vec4 aus;
vec4 leinwand(vec2 ort) {
  vec4 c = texture(uFenster, (ort - uFensterLage.xy) / uFensterLage.zw);
  if (uMitUnten) c += texture(uUnten, ort / uLeinwand) * (1.0 - c.a);
  return c;
}
void main() {
  vec2 ort = uUrsprung + gl_FragCoord.xy * uTeilung;
  if (uArt == 1) {
    vec4 s = vec4(0.0);
    float g = 0.0;
    for (int i = 0; i < 24; i++) {
      float w = float(i) * 2.399963, r = sqrt((float(i) + 0.5) / 24.0);
      float k = 1.0 - 0.6 * r;
      s += leinwand(uMitte + vec2(cos(w), sin(w)) * r * uRadius * 0.8) * k;
      g += k;
    }
    aus = mix(s / g, texelFetch(uAlt, ivec2(0), 0), uZug);
  } else if (uArt == 2) {
    float r = max(1.5, uRadius * 0.3);
    vec4 s = leinwand(ort) * 0.16;
    for (int i = 0; i < 12; i++) {
      float w = float(i) * 2.399963, q = sqrt((float(i) + 0.5) / 12.0);
      s += leinwand(ort + vec2(cos(w), sin(w)) * q * r) * 0.07;
    }
    aus = s;
  } else if (uArt == 3) {
    float d = length(ort - uMitte) / uRadius;
    float m = d < 1.0 ? (1.0 - d * d) * (1.0 - d * d) : 0.0;
    aus = leinwand(ort - uWeg * m * uStaerke);
  } else if (uArt == 4) {
    vec2 q = ort + uVersatz;
    aus = any(lessThan(q, vec2(0.0))) || any(greaterThan(q, uLeinwand)) ? vec4(0.0) : texture(uQuelle, q / uLeinwand);
  } else {
    aus = mix(leinwand(ort), texelFetch(uAlt, ivec2(gl_FragCoord.xy), 0), uZug);
  }
}`;

/**
 * Fleck ablegen, in zwei Schritten ohne eigene Rückkopplung: erst die Leinwand im Fenster um die Maske abschwächen,
 * dann den Fleck mit der Maske dazuzählen.
 */
export const ABLEGEN_F = `${KOPF}${MASKE}${PIGMENT_GLSL}${AUSWAHL}
uniform bool uDazu;
uniform sampler2D uFleck;
uniform bool uEinfarbig;
uniform vec2 uUrsprung;
uniform float uTeilung;
uniform vec2 uFleckGroesse;
uniform float uLadung;
uniform bool uPigment;
uniform bool uAlphaSperre;
uniform bool uVollflaechig;
out vec4 aus;
void main() {
  float m = uVollflaechig ? (length(vUv) < 1.0 ? 1.0 : 0.0) : maske() * vDeckung;
  m *= auswahl(vOrt);
  if (m <= 0.0) discard;
  if (!uDazu) { aus = vec4(0.0, 0.0, 0.0, m); return; }
  vec4 c = uEinfarbig ? texelFetch(uFleck, ivec2(0), 0) : texture(uFleck, (vOrt - uUrsprung) / uTeilung / uFleckGroesse);
  if (uLadung > 0.0) {
    vec3 da = c.a > 0.001 ? clamp(c.rgb / c.a, 0.0, 1.0) : vFarbe;
    // Auf leerem Grund trägt der Pinsel nur seine eigene Farbe.
    float t = uLadung / max(uLadung + c.a * (1.0 - uLadung), 0.001);
    // Ein gut beladener Pinsel deckt auch auf leerem Grund; erst wenn die Farbe zur Neige geht, wird er durchsichtig.
    float a = mix(c.a, 1.0, smoothstep(0.0, 0.6, uLadung));
    c = vec4((uPigment ? pigmentMischen(da, vFarbe, t) : mix(da, vFarbe, t)) * a, a);
  }
  aus = uAlphaSperre ? vec4(c.a > 0.001 ? c.rgb / c.a : vec3(0.0), 1.0) * m : c * m;
}`;

// ---------- Verschieben und Anpassen ----------

/** Loch in der Ebene, wo die Auswahl herausgehoben ist, darüber das Herausgehobene an seiner neuen Lage. */
export const VERSCHIEBEN_F = `${KOPF}${AUSWAHL}
uniform sampler2D uEbene;
uniform mat3 uZurueck; // Leinwand nach Quelle
uniform bool uNurInhalt;
out vec4 aus;
vec4 inhalt(vec2 ort) {
  if (any(lessThan(ort, vec2(0.0))) || any(greaterThan(ort, uGroesse))) return vec4(0.0);
  return texture(uEbene, ort / uGroesse) * auswahl(ort);
}
/** Mit Perspektive; hinter dem Horizont liegt nichts. */
vec2 quelle(vec2 p) {
  vec3 q = uZurueck * vec3(p, 1.0);
  return q.z > 1e-6 ? q.xy / q.z : vec2(-1e5);
}
void main() {
  vec2 p = gl_FragCoord.xy;
  vec4 s = vec4(0.0);
  vec2 q = quelle(p);
  vec2 dx = quelle(p + vec2(1.0, 0.0)) - q, dy = quelle(p + vec2(0.0, 1.0)) - q;
  float klein = max(length(dx), length(dy));
  if (klein > 1.05) {
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) s += inhalt(q + dx * ((float(x) + 0.5) * 0.25 - 0.5) + dy * ((float(y) + 0.5) * 0.25 - 0.5));
    s /= 16.0;
  } else {
    s = inhalt(q);
  }
  vec4 l = texelFetch(uEbene, ivec2(p), 0) * (1.0 - auswahl(p));
  aus = uNurInhalt ? s : s + l * (1.0 - s.a);
}`;

/** Farbfilter; die unscharfe Fassung kommt für Schärfen aus uWeich. */
export const FILTER_F = `${KOPF}${AUSWAHL}
uniform sampler2D uEbene;
uniform sampler2D uWeich;
uniform int uFilter;
uniform vec4 uWerte;
uniform vec3 uDunkel;
uniform vec3 uHell;
out vec4 aus;
vec3 zuHsl(vec3 c) {
  float x = max(c.r, max(c.g, c.b)), n = min(c.r, min(c.g, c.b)), d = x - n, l = (x + n) * 0.5;
  if (d <= 0.0) return vec3(0.0, 0.0, l);
  float h = x == c.r ? (c.g - c.b) / d : x == c.g ? (c.b - c.r) / d + 2.0 : (c.r - c.g) / d + 4.0;
  return vec3(fract(h / 6.0), d / (1.0 - abs(2.0 * l - 1.0) + 1e-5), l);
}
vec3 ausHsl(vec3 h) {
  vec3 k = clamp(abs(mod(h.x * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return h.z + h.y * (k - 0.5) * (1.0 - abs(2.0 * h.z - 1.0));
}
float zufall(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 l = texelFetch(uEbene, p, 0);
  vec4 neu = l;
  vec3 c = l.a > 0.0 ? l.rgb / l.a : vec3(0.0);
  if (uFilter == 0) {
    vec3 h = zuHsl(c);
    h.x = fract(h.x + uWerte.x + 1.0);
    h.y = clamp(uWerte.y > 0.0 ? h.y + (1.0 - h.y) * h.y * uWerte.y * 2.0 : h.y * (1.0 + uWerte.y), 0.0, 1.0);
    c = ausHsl(h);
    c = uWerte.z > 0.0 ? c + (1.0 - c) * uWerte.z : c * (1.0 + uWerte.z);
    neu = vec4(clamp(c, 0.0, 1.0) * l.a, l.a);
  } else if (uFilter == 1) {
    c = (c - 0.5) * (uWerte.x > 0.0 ? 1.0 + uWerte.x * 2.5 : 1.0 + uWerte.x * 0.9) + 0.5 + uWerte.y * 0.5;
    c = pow(clamp(c, 0.0, 1.0), vec3(exp2(-uWerte.z * 1.5)));
    neu = vec4(c * l.a, l.a);
  } else if (uFilter == 2) {
    neu = texelFetch(uWeich, p, 0);
  } else if (uFilter == 3) {
    vec4 w = texelFetch(uWeich, p, 0);
    neu = l.a > 0.0 ? vec4(clamp(l.rgb + (l.rgb - w.rgb) * uWerte.y * 3.0, vec3(0.0), vec3(l.a)), l.a) : l;
  } else if (uFilter == 4) {
    float n = (zufall(floor(gl_FragCoord.xy / max(uWerte.y, 1.0))) - 0.5) * uWerte.x;
    neu = vec4(clamp(c + n, 0.0, 1.0) * l.a, l.a);
  } else if (uFilter == 5) {
    neu = vec4((1.0 - c) * l.a, l.a);
  } else if (uFilter == 6) {
    neu = vec4(mix(uDunkel, uHell, smoothstep(uWerte.x * 0.5, 1.0 - uWerte.x * 0.5, dot(c, vec3(0.299, 0.587, 0.114)))) * l.a, l.a);
  } else if (uFilter == 7) {
    c = pow(clamp((c - uWerte.x) / max(uWerte.y - uWerte.x, 0.004), 0.0, 1.0), vec3(exp2(-uWerte.z * 2.0)));
    neu = vec4(c * l.a, l.a);
  } else if (uFilter == 8) {
    // In den Mitteltönen am stärksten; die Helligkeit bleibt, wie sie war.
    float h = dot(c, vec3(0.299, 0.587, 0.114));
    vec3 v = clamp(c + uWerte.xyz * 0.5 * (1.0 - abs(2.0 * h - 1.0) * 0.7), 0.0, 1.0);
    neu = vec4(clamp(v + h - dot(v, vec3(0.299, 0.587, 0.114)), 0.0, 1.0) * l.a, l.a);
  } else if (uFilter == 9) {
    neu = vec4(mix(c, vec3(clamp(dot(c, vec3(0.299 + uWerte.y * 0.4, 0.587, 0.114 - uWerte.y * 0.4)), 0.0, 1.0)), uWerte.x) * l.a, l.a);
  } else if (uFilter == 10) {
    neu = vec4(floor(min(c, 0.9999) * uWerte.x) / (uWerte.x - 1.0) * l.a, l.a);
  }
  aus = mix(l, neu, auswahl(gl_FragCoord.xy));
}`;

/** Weichzeichnen in einer Richtung; große Radien nehmen weitere Schritte. */
export const WEICH_F = `${KOPF}
uniform sampler2D uBild;
uniform vec2 uRichtung;
uniform float uRadius;
uniform vec2 uGroesse;
out vec4 aus;
void main() {
  float sigma = max(uRadius * 0.5, 0.01), schritt = max(1.0, uRadius / 24.0), g = 0.0;
  vec4 s = vec4(0.0);
  for (int i = -24; i <= 24; i++) {
    float d = float(i) * schritt;
    if (abs(d) > uRadius) continue;
    float w = exp(-0.5 * d * d / (sigma * sigma));
    s += texture(uBild, (gl_FragCoord.xy + uRichtung * d) / uGroesse) * w;
    g += w;
  }
  aus = s / g;
}`;

/** Fläche mit einer Farbe durch eine Maske füllen (Strichpuffer). */
/** Farbverlauf von uVon nach uNach, gerade oder rund; ein Hauch Rauschen verhindert Streifen. */
export const VERLAUF_F = `${KOPF}
uniform vec2 uVon;
uniform vec2 uNach;
uniform bool uRund;
uniform vec4 uAnfang; // vormultipliziert
uniform vec4 uEnde;
out vec4 aus;
float rauschen(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec2 d = uNach - uVon, p = gl_FragCoord.xy - uVon;
  float t = uRund ? length(p) / max(length(d), 1e-3) : dot(p, d) / max(dot(d, d), 1e-3);
  vec4 c = mix(uAnfang, uEnde, clamp(t, 0.0, 1.0));
  c.a = clamp(c.a + (c.a > 0.004 && c.a < 0.996 ? (rauschen(gl_FragCoord.xy) - 0.5) / 255.0 : 0.0), 0.0, 1.0);
  aus = vec4(clamp(c.rgb + (rauschen(gl_FragCoord.xy + 7.0) - 0.5) / 255.0, vec3(0.0), vec3(c.a)), c.a);
}`;

export const FUELLEN_F = `${KOPF}
uniform sampler2D uMaske;
uniform vec3 uFarbe;
uniform vec2 uGroesse;
out vec4 aus;
void main() {
  float a = texture(uMaske, gl_FragCoord.xy / uGroesse).r;
  aus = vec4(uFarbe * a, a);
}`;
