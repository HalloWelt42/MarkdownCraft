/**
 * Gesamtsicherung einspielen: ZIP lesen und prüfen, Plan zeigen, dann nur die gewählten Einträge anlegen.
 * Nichts wird überschrieben oder gelöscht; Kopien bekommen eine neue Kennung (`plan.ts`). Die Ziele kommen von außen.
 */
import type { Ergebnis } from '../ablage/schnittstelle';
import { istHandschrift, istSeitenDatei, liegtIn } from '../kern/pfade';
import { KLARTEXT_ORDNER } from '../ablage/klartext-ordner';
import { eintragZuordnen, einstellungenLesen, manifestLesen, SICHERUNG, SICHERUNG_GRENZEN, type Manifest } from './format';
import type { PlanEintrag } from './plan';
import { zipLesen, ZipZuGrossZumLesen } from './zip-lesen';

/** Keine Sicherung von MarkdownCraft (anderes ZIP) oder eine aus einer neueren Fassung. */
export class KeineSicherung extends Error {
  constructor() {
    super('keine Sicherung');
    this.name = 'KeineSicherung';
  }
}

/** Was in einem Bereich der Sicherung liegt, für die Zeile im Plan. */
export interface BereichsInhalt {
  seiten: number;
  handschrift: number;
  dateien: number;
}

export interface GeleseneSicherung {
  manifest: Manifest;
  /** Dateien je Bereich (Pfad relativ zum Bereich). */
  bereiche: Map<string, Map<string, Uint8Array>>;
  dokumente: Map<string, { name: string; daten: Uint8Array }>;
  einstellungen: Record<string, string>;
  /** Einträge des ZIP, die nicht passten und draußen bleiben. */
  abgelehnt: string[];
}

/** Liest und prüft eine Sicherung; wirft `KeineSicherung`, `ZipUnlesbar` oder `ZipZuGrossZumLesen`. */
export async function sicherungLesen(
  datei: Blob,
  erlaubteEinstellung: (schluessel: string) => boolean,
  ersatzName: string,
): Promise<GeleseneSicherung> {
  if (datei.size > SICHERUNG_GRENZEN.zipBytes) throw new ZipZuGrossZumLesen();
  const inhalt = await zipLesen(new Uint8Array(await datei.arrayBuffer()), (name) => eintragZuordnen(name) !== null);
  const roh = inhalt.dateien.get(SICHERUNG.manifest);
  const manifest = roh ? manifestLesen(new TextDecoder().decode(roh), ersatzName) : null;
  if (!manifest) throw new KeineSicherung();
  const bereichIds = new Set(manifest.bereiche.map((b) => b.id));
  const dokumentNamen = new Map(manifest.dokumente.map((d) => [d.id, d.name]));
  const gelesen: GeleseneSicherung = { manifest, bereiche: new Map(), dokumente: new Map(), einstellungen: {}, abgelehnt: [...inhalt.abgelehnt] };
  for (const [name, daten] of inhalt.dateien) {
    const z = eintragZuordnen(name);
    if (!z || z.art === 'manifest') continue;
    if (z.art === 'einstellungen') {
      if (manifest.einstellungen) gelesen.einstellungen = einstellungenLesen(new TextDecoder().decode(daten), erlaubteEinstellung);
    } else if (z.art === 'bereich' && bereichIds.has(z.id)) {
      let dateien = gelesen.bereiche.get(z.id);
      if (!dateien) gelesen.bereiche.set(z.id, (dateien = new Map()));
      dateien.set(z.pfad, daten);
    } else if (z.art === 'dokument' && dokumentNamen.get(z.id) === z.name) {
      gelesen.dokumente.set(z.id, { name: z.name, daten });
    } else gelesen.abgelehnt.push(name);
  }
  // Was das Inhaltsverzeichnis nennt, aber nicht im ZIP liegt, fällt aus dem Plan.
  manifest.dokumente = manifest.dokumente.filter((d) => gelesen.dokumente.has(d.id));
  manifest.bereiche = manifest.bereiche.map((b) => {
    const dateien = gelesen.bereiche.get(b.id) ?? new Map<string, Uint8Array>();
    return { ...b, dateien: dateien.size, bytes: [...dateien.values()].reduce((n, d) => n + d.length, 0) };
  });
  return gelesen;
}

/** Seiten und Handschrift-Notizen eines gesicherten Bereichs (ohne `.klartext/`). */
export function bereichsInhalt(gelesen: GeleseneSicherung, id: string): BereichsInhalt {
  const pfade = [...(gelesen.bereiche.get(id)?.keys() ?? [])].filter((p) => !liegtIn(p, KLARTEXT_ORDNER));
  const handschrift = pfade.filter((p) => istHandschrift(p)).length;
  return { seiten: pfade.filter((p) => istSeitenDatei(p)).length - handschrift, handschrift, dateien: pfade.length };
}

export interface EinspielZiele {
  bereichAnlegen(name: string, wunschId: string | null, dateien: AsyncIterable<{ pfad: string; daten: Uint8Array }>): Promise<Ergebnis<{ id: string }>>;
  dokumentAnlegen(name: string, daten: Uint8Array, wunschId: string | null): Promise<Ergebnis<{ id: string }>>;
  einstellungenSetzen(werte: Record<string, string>): void;
}

export interface EinspielErgebnis {
  angelegt: { art: 'bereich' | 'dokument'; id: string; name: string }[];
  /** Einträge, die sich nicht anlegen ließen (Name nach dem Einspielen). */
  gescheitert: string[];
  einstellungen: boolean;
}

async function* dateienAus(dateien: Map<string, Uint8Array>): AsyncIterable<{ pfad: string; daten: Uint8Array }> {
  for (const [pfad, daten] of dateien) yield { pfad, daten };
}

/** Spielt die gewählten Einträge des Plans ein; eine Kopie bekommt eine neue Kennung, ein neuer Eintrag behält seine. */
export async function einspielen(
  gelesen: GeleseneSicherung,
  gewaehlt: PlanEintrag[],
  mitEinstellungen: boolean,
  ziele: EinspielZiele,
  fortschritt?: (fertig: number, gesamt: number) => void,
): Promise<EinspielErgebnis> {
  const ergebnis: EinspielErgebnis = { angelegt: [], gescheitert: [], einstellungen: false };
  let fertig = 0;
  for (const e of gewaehlt) {
    const wunschId = e.status === 'neu' ? e.id : null;
    if (e.art === 'bereich') {
      const r = await ziele.bereichAnlegen(e.zielName, wunschId, dateienAus(gelesen.bereiche.get(e.id) ?? new Map()));
      if (r.ok) ergebnis.angelegt.push({ art: 'bereich', id: r.wert.id, name: e.zielName });
      else ergebnis.gescheitert.push(e.zielName);
    } else {
      const d = gelesen.dokumente.get(e.id);
      const r = d ? await ziele.dokumentAnlegen(e.zielName, d.daten, wunschId) : null;
      if (r?.ok) ergebnis.angelegt.push({ art: 'dokument', id: r.wert.id, name: e.zielName });
      else ergebnis.gescheitert.push(e.zielName);
    }
    fortschritt?.(++fertig, gewaehlt.length);
  }
  if (mitEinstellungen && Object.keys(gelesen.einstellungen).length) {
    ziele.einstellungenSetzen(gelesen.einstellungen);
    ergebnis.einstellungen = true;
  }
  return ergebnis;
}
