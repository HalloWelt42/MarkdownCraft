/**
 * Gesamtsicherung schreiben: alle Bereiche und Dokumente im Speicher dieses Browsers samt Einstellungen in
 * ein ZIP (Format in `format.ts`). Die Quellen kommen von außen herein, so prüfen Tests den Ablauf ohne Browser.
 */
import type { Ergebnis } from '../ablage/schnittstelle';
import { passtInZip, ZipSchreiber, ZipZuGross } from '../export/zip';
import { SICHERUNG, type GesicherterBereich, type GesichertesDokument, type Manifest } from './format';

/** Eine Datei, die erst beim Packen gelesen wird. */
export interface SpaeteDatei {
  pfad: string;
  datei: () => Promise<Blob>;
}

export interface SicherungsQuellen {
  /** Fassung von MarkdownCraft, steht im Inhaltsverzeichnis. */
  app: string;
  uhr: () => number;
  bereiche(): Promise<{ id: string; name: string; angelegt: number }[]>;
  dateienVon(id: string): Promise<Ergebnis<SpaeteDatei[]>>;
  dokumente(): Promise<{ id: string; name: string; groesse: number }[]>;
  dokumentLesen(id: string): Promise<Ergebnis<{ name: string; daten: Blob }>>;
  /** Was von den Einstellungen mitgeht (Schlüssel und Wert). */
  einstellungen(): Record<string, string>;
}

export interface SicherungsUmfang {
  bereiche: number;
  dokumente: number;
  dateien: number;
  bytes: number;
}

export interface SicherungsStand {
  fertig: number;
  gesamt: number;
}

export interface Sicherung {
  zip: Blob;
  manifest: Manifest;
  /** Bereiche oder Dokumente, die sich nicht lesen ließen (Namen); sie fehlen in der Sicherung. */
  fehlend: string[];
}

interface Gesammelt {
  bereiche: (GesicherterBereich & { dateiListe: SpaeteDatei[] })[];
  dokumente: GesichertesDokument[];
  fehlend: string[];
}

async function groesse(d: SpaeteDatei): Promise<number> {
  try {
    return (await d.datei()).size;
  } catch {
    return 0;
  }
}

async function sammeln(q: SicherungsQuellen): Promise<Gesammelt> {
  const g: Gesammelt = { bereiche: [], dokumente: [], fehlend: [] };
  for (const b of await q.bereiche()) {
    const dateien = await q.dateienVon(b.id);
    if (!dateien.ok) {
      g.fehlend.push(b.name);
      continue;
    }
    let bytes = 0;
    for (const d of dateien.wert) bytes += await groesse(d);
    g.bereiche.push({ ...b, dateien: dateien.wert.length, bytes, dateiListe: dateien.wert });
  }
  for (const d of await q.dokumente()) g.dokumente.push({ id: d.id, name: d.name, bytes: d.groesse });
  return g;
}

/** Was eine Sicherung jetzt umfassen würde; liest nur Namen und Größen. */
export async function sicherungsUmfang(q: SicherungsQuellen): Promise<SicherungsUmfang> {
  const g = await sammeln(q);
  return {
    bereiche: g.bereiche.length,
    dokumente: g.dokumente.length,
    dateien: g.bereiche.reduce((n, b) => n + b.dateien, 0) + g.dokumente.length,
    bytes: g.bereiche.reduce((n, b) => n + b.bytes, 0) + g.dokumente.reduce((n, d) => n + d.bytes, 0),
  };
}

const bytesVon = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

/**
 * Schreibt die Sicherung. Wirft `ZipZuGross` vorab, wenn alles nicht in ein ZIP passt, und `AbortError` beim Abbruch.
 * Eine Datei, die sich unterwegs nicht lesen lässt, fehlt; ihr Bereich steht dann in `fehlend`.
 */
export async function sicherungErstellen(
  q: SicherungsQuellen,
  lauf: { signal?: AbortSignal; fortschritt?: (stand: SicherungsStand) => void } = {},
): Promise<Sicherung> {
  const g = await sammeln(q);
  const dateien = g.bereiche.reduce((n, b) => n + b.dateien, 0) + g.dokumente.length + 2;
  const bytes = g.bereiche.reduce((n, b) => n + b.bytes, 0) + g.dokumente.reduce((n, d) => n + d.bytes, 0);
  if (!passtInZip(dateien, bytes)) throw new ZipZuGross();
  const schreiber = new ZipSchreiber();
  const fehlend = new Set(g.fehlend);
  const einstellungen = q.einstellungen();
  const manifest: Manifest = {
    format: SICHERUNG.format,
    fassung: SICHERUNG.fassung,
    app: q.app,
    erstellt: q.uhr(),
    bereiche: g.bereiche.map(({ dateiListe: _, ...b }) => b),
    dokumente: [],
    einstellungen: Object.keys(einstellungen).length > 0,
  };
  const text = (wert: unknown) => new TextEncoder().encode(JSON.stringify(wert, null, 2));
  let fertig = 0;
  const weiter = () => lauf.fortschritt?.({ fertig: ++fertig, gesamt: dateien });
  for (const b of g.bereiche) {
    for (const d of b.dateiListe) {
      let daten: Uint8Array;
      try {
        daten = await bytesVon(await d.datei());
      } catch {
        fehlend.add(b.name);
        weiter();
        continue;
      }
      await schreiber.hinzufuegen({ name: `${SICHERUNG.bereiche}/${b.id}/${d.pfad}`, daten }, lauf.signal);
      weiter();
    }
  }
  for (const d of g.dokumente) {
    const gelesen = await q.dokumentLesen(d.id);
    if (gelesen.ok) {
      const daten = await bytesVon(gelesen.wert.daten);
      await schreiber.hinzufuegen({ name: `${SICHERUNG.dokumente}/${d.id}/${gelesen.wert.name}`, daten }, lauf.signal);
      manifest.dokumente.push({ id: d.id, name: gelesen.wert.name, bytes: daten.length });
    } else fehlend.add(d.name);
    weiter();
  }
  if (manifest.einstellungen) await schreiber.hinzufuegen({ name: SICHERUNG.einstellungen, daten: text(einstellungen) }, lauf.signal);
  weiter();
  // Das Inhaltsverzeichnis kommt zuletzt hinein, weil es erst dann weiß, welche Dokumente sich lesen ließen.
  await schreiber.hinzufuegen({ name: SICHERUNG.manifest, daten: text(manifest) }, lauf.signal);
  weiter();
  return { zip: schreiber.abschliessen(), manifest, fehlend: [...fehlend] };
}

/** Name der Datei: markdowncraft-sicherung-2026-12-14.zip (Tag in Ortszeit). */
export function sicherungsDateiname(zeit: number): string {
  const d = new Date(zeit);
  const zwei = (n: number) => String(n).padStart(2, '0');
  return `markdowncraft-sicherung-${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}.zip`;
}

