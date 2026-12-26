/**
 * PNG verlustfrei schreiben und lesen. Der Weg über eine Zeichenfläche des Browsers rundet halbdurchsichtige
 * Farben, nach vielen Sicherungen wäre das zu sehen. Hier stehen die Pixel genau so in der Datei, wie der Malkern sie
 * hält: Aus vormultiplizierten Werten wird die volle Farbe, und der Rückweg trifft wieder denselben Wert.
 */

const KENNUNG = [137, 80, 78, 71, 13, 10, 26, 10];

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc(daten: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < daten.length; i++) c = CRC[(c ^ daten[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Vormultiplizierte Werte in volle Farben. */
export function geloest(p: Uint8Array): Uint8Array {
  const aus = new Uint8Array(p.length);
  for (let i = 0; i < p.length; i += 4) {
    const a = p[i + 3];
    if (a === 255) {
      aus[i] = p[i];
      aus[i + 1] = p[i + 1];
      aus[i + 2] = p[i + 2];
    } else if (a) {
      aus[i] = Math.min(255, Math.round((p[i] * 255) / a));
      aus[i + 1] = Math.min(255, Math.round((p[i + 1] * 255) / a));
      aus[i + 2] = Math.min(255, Math.round((p[i + 2] * 255) / a));
    }
    aus[i + 3] = a;
  }
  return aus;
}

/** Volle Farben in vormultiplizierte Werte. */
export function vormultipliziert(p: Uint8Array): Uint8Array {
  const aus = new Uint8Array(p.length);
  for (let i = 0; i < p.length; i += 4) {
    const a = p[i + 3];
    aus[i] = Math.round((p[i] * a) / 255);
    aus[i + 1] = Math.round((p[i + 1] * a) / 255);
    aus[i + 2] = Math.round((p[i + 2] * a) / 255);
    aus[i + 3] = a;
  }
  return aus;
}

async function durch(daten: Uint8Array, strom: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const schreiber = strom.writable.getWriter();
  const fertig = schreiber.write(daten as Uint8Array<ArrayBuffer>).then(() => schreiber.close());
  const aus = new Uint8Array(await new Response(strom.readable).arrayBuffer());
  await fertig;
  return aus;
}

function abschnitt(art: string, daten: Uint8Array): Uint8Array {
  const aus = new Uint8Array(daten.length + 12);
  const sicht = new DataView(aus.buffer);
  sicht.setUint32(0, daten.length);
  for (let i = 0; i < 4; i++) aus[4 + i] = art.charCodeAt(i);
  aus.set(daten, 8);
  sicht.setUint32(daten.length + 8, crc(aus.subarray(4, daten.length + 8)));
  return aus;
}

/** Zeilen filtern: Unterschied nach links oder nach oben, je Zeile was kleinere Werte ergibt. */
function filtern(p: Uint8Array, breite: number, hoehe: number): Uint8Array {
  const n = breite * 4;
  const aus = new Uint8Array((n + 1) * hoehe);
  for (let y = 0; y < hoehe; y++) {
    const z = y * n;
    const a = y * (n + 1);
    let links = 0;
    let oben = 0;
    for (let i = 0; i < n; i += 4) {
      for (let k = 0; k < 4; k++) {
        const w = p[z + i + k];
        const l = (w - (i ? p[z + i + k - 4] : 0)) & 255;
        const o = (w - (y ? p[z - n + i + k] : 0)) & 255;
        links += l < 128 ? l : 256 - l;
        oben += o < 128 ? o : 256 - o;
      }
    }
    const nachOben = y > 0 && oben <= links;
    aus[a] = nachOben ? 2 : 1;
    for (let i = 0; i < n; i++) aus[a + 1 + i] = p[z + i] - (nachOben ? p[z - n + i] : i >= 4 ? p[z + i - 4] : 0);
  }
  return aus;
}

/** RGBA (volle Farben, erste Zeile oben) als PNG. */
export async function pngSchreiben(p: Uint8Array, breite: number, hoehe: number): Promise<Uint8Array> {
  const kopf = new Uint8Array(13);
  const sicht = new DataView(kopf.buffer);
  sicht.setUint32(0, breite);
  sicht.setUint32(4, hoehe);
  kopf.set([8, 6, 0, 0, 0], 8);
  const teile = [
    new Uint8Array(KENNUNG), abschnitt('IHDR', kopf), abschnitt('sRGB', new Uint8Array([0])),
    abschnitt('IDAT', await durch(filtern(p, breite, hoehe), new CompressionStream('deflate'))), abschnitt('IEND', new Uint8Array(0)),
  ];
  const aus = new Uint8Array(teile.reduce((s, t) => s + t.length, 0));
  let ort = 0;
  for (const t of teile) {
    aus.set(t, ort);
    ort += t.length;
  }
  return aus;
}

export interface Pixelbild {
  breite: number;
  hoehe: number;
  daten: Uint8Array;
}

/**
 * Liest ein PNG mit 8 Bit RGBA ohne Zeilensprung (alles, was `pngSchreiben` schreibt, und das meiste andere mit
 * Durchsicht). Null, wenn die Datei eine andere Art PNG oder beschädigt ist; dann hilft der Browser.
 */
export async function pngLesen(datei: Uint8Array): Promise<Pixelbild | null> {
  if (KENNUNG.some((w, i) => datei[i] !== w)) return null;
  const sicht = new DataView(datei.buffer, datei.byteOffset, datei.byteLength);
  let breite = 0;
  let hoehe = 0;
  const stuecke: Uint8Array[] = [];
  for (let ort = 8; ort + 12 <= datei.length; ) {
    const laenge = sicht.getUint32(ort);
    const art = String.fromCharCode(...datei.subarray(ort + 4, ort + 8));
    const daten = datei.subarray(ort + 8, ort + 8 + laenge);
    if (daten.length < laenge) return null;
    if (art === 'IHDR') {
      breite = sicht.getUint32(ort + 8);
      hoehe = sicht.getUint32(ort + 12);
      if (daten[8] !== 8 || daten[9] !== 6 || daten[12] !== 0 || breite * hoehe > 1e8) return null;
    } else if (art === 'IDAT') {
      stuecke.push(daten);
    } else if (art === 'IEND') {
      break;
    }
    ort += laenge + 12;
  }
  if (!breite || !hoehe || !stuecke.length) return null;
  const gepackt = new Uint8Array(stuecke.reduce((s, t) => s + t.length, 0));
  let ab = 0;
  for (const s of stuecke) {
    gepackt.set(s, ab);
    ab += s.length;
  }
  let roh: Uint8Array;
  try {
    roh = await durch(gepackt, new DecompressionStream('deflate'));
  } catch {
    return null;
  }
  const n = breite * 4;
  if (roh.length < (n + 1) * hoehe) return null;
  const aus = new Uint8Array(n * hoehe);
  for (let y = 0; y < hoehe; y++) {
    const filter = roh[y * (n + 1)];
    const q = y * (n + 1) + 1;
    const z = y * n;
    for (let i = 0; i < n; i++) {
      const links = i >= 4 ? aus[z + i - 4] : 0;
      const oben = y ? aus[z - n + i] : 0;
      let dazu = 0;
      if (filter === 1) dazu = links;
      else if (filter === 2) dazu = oben;
      else if (filter === 3) dazu = (links + oben) >> 1;
      else if (filter === 4) {
        const schraeg = y && i >= 4 ? aus[z - n + i - 4] : 0;
        const s = links + oben - schraeg;
        const [dl, dO, ds] = [Math.abs(s - links), Math.abs(s - oben), Math.abs(s - schraeg)];
        dazu = dl <= dO && dl <= ds ? links : dO <= ds ? oben : schraeg;
      } else if (filter) return null;
      aus[z + i] = roh[q + i] + dazu;
    }
  }
  return { breite, hoehe, daten: aus };
}
