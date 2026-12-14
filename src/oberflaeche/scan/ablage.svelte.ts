/**
 * Ablageordner einer Scanmappe (Stufe C): einrichten, nachsehen, was wartet, und übernehmen. Regeln und Format
 * stehen in `scan/ablage.ts`; hier läuft alles über die Ablage des offenen Bereichs, also über jeden Speicher.
 *
 * Übernommen wird, solange die Mappe offen ist: beim Öffnen, auf Knopfdruck oder, mit "von selbst", sobald sich im
 * Bereich etwas ändert. Von selbst nimmt die Mappe nur Dateien, die sich eine Weile nicht mehr ändern; ein Scanner, der
 * noch schreibt, wird abgewartet. Mit Unterordner "Erledigt" verschiebt sie jede Datei zuerst dorthin und liest sie dann:
 * Hat ein anderes Gerät die Datei schon verschoben, lässt sie sie aus. Was sich nicht lesen lässt, bleibt dort liegen und
 * wird genannt; gelöscht wird nichts.
 */
import type { Arbeitsbereich, Eintrag, RelPfad } from '../../ablage/schnittstelle';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dateiName, verbinden } from '../../kern/pfade';
import { vorschauOeffnen } from '../../pdf/vorschau';
import { ABLAGE, ablageArt, bildTyp, erledigtPfad, pdfPixel, ruhende, wartendeDateien, type AblageWahl } from '../../scan/ablage';
import { seitenEinfuegen, type MappeAngaben } from '../../scan/mappe';
import { T } from '../../texte/huelle';
import { fehlerText } from '../logik/fehler';
import { melden } from '../zustand/meldungen.svelte';
import { arbeit, arbeitBeginnen, arbeitEnde, bilderSchreiben, mappeAendern } from './mappe.svelte';
import { mappen } from './mappen.svelte';

const A = T.scan.ablage;

/** Richtet den Ablageordner der Mappe ein oder ändert ihn; null löst ihn (die Dateien im Ordner bleiben, wie sie sind). */
export async function ablageSetzen(ordner: RelPfad, wahl: AblageWahl | null): Promise<boolean> {
  const neu = await mappeAendern(ordner, (m) => {
    const { ablage: _alt, ...ohne } = m;
    return wahl ? { ...ohne, ablage: wahl } : ohne;
  });
  return !!neu;
}

export type AblageBlick = { ok: true; dateien: Eintrag[] } | { ok: false; fehlt: boolean };

/** Was im Ablageordner auf Übernahme wartet, nach Namen sortiert. */
export async function ablageAnsehen(wahl: AblageWahl): Promise<AblageBlick> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return { ok: false, fehlt: false };
  const r = await bereich.auflisten(wahl.ordner);
  if (!r.ok) return { ok: false, fehlt: r.fehler.art === 'nicht_gefunden' };
  return { ok: true, dateien: wartendeDateien(r.wert, wahl) };
}

/** Mappen, die gerade übernehmen, und solche, bei denen währenddessen etwas Neues kam (danach noch einmal nachsehen). */
const laufend = new Set<RelPfad>();
const nachlauf = new Set<RelPfad>();

/**
 * Übernimmt die wartenden Dateien als Seiten ans Ende, in der Reihenfolge ihrer Namen; ein PDF wird zu je einer Seite
 * je PDF-Seite. `ruhig`: nur Dateien, die sich seit `ABLAGE.ruheMs` nicht mehr geändert haben (von selbst übernehmen).
 * Gibt die Zahl der neuen Seiten zurück.
 */
export async function ablageUebernehmen(ordner: RelPfad, wahl: AblageWahl, optionen: { ruhig?: boolean } = {}): Promise<number> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return 0;
  if (laufend.has(ordner) || arbeit.ordner === ordner) {
    nachlauf.add(ordner);
    return 0;
  }
  laufend.add(ordner);
  let unruhig = false;
  try {
    const blick = await ablageAnsehen(wahl);
    if (!blick.ok || !blick.dateien.length) return 0;
    let dateien = blick.dateien;
    if (optionen.ruhig) {
      await new Promise((fertig) => setTimeout(fertig, ABLAGE.ruheMs));
      const danach = await ablageAnsehen(wahl);
      if (!danach.ok) return 0;
      dateien = ruhende(dateien, danach.dateien);
      unruhig = dateien.length < danach.dateien.length;
      if (!dateien.length) return 0;
    }
    if (arbeitsbereich.zustand.bereich !== bereich) return 0;
    return await uebernehmen(bereich, ordner, wahl, dateien);
  } finally {
    laufend.delete(ordner);
    if (nachlauf.delete(ordner) || unruhig) {
      // Mit dem neuesten Stand der Mappe, falls die Ablage inzwischen geändert wurde.
      const jetzt = mappen.stand(ordner)?.angaben?.ablage;
      if (jetzt?.automatisch && arbeitsbereich.zustand.bereich === bereich) {
        setTimeout(() => void ablageUebernehmen(ordner, jetzt, { ruhig: true }), unruhig ? ABLAGE.ruheMs : 0);
      }
    }
  }
}

async function uebernehmen(bereich: Arbeitsbereich, ordner: RelPfad, wahl: AblageWahl, dateien: readonly Eintrag[]): Promise<number> {
  arbeitBeginnen(ordner, A.uebernimmt, dateien.length);
  const namen: string[] = [];
  /** Ohne "Erledigt": Dateien, die die Mappe nicht noch einmal nehmen soll (übernommen oder unlesbar). */
  const gemerkt: string[] = [];
  const nicht: string[] = [];
  try {
    const belegt = wahl.erledigt ? await erledigtVorbereiten(bereich, wahl) : new Set<string>();
    if (!belegt) return 0;
    for (const e of dateien) {
      let pfad = e.pfad;
      if (wahl.erledigt) {
        const v = await bereich.verschieben(e.pfad, erledigtPfad(wahl.ordner, wahl.erledigt, e.name, belegt));
        if (!v.ok) {
          // Nicht mehr da: Ein anderes Gerät war schneller. Sonst nennen, die Datei bleibt, wo sie ist.
          if (v.fehler.art !== 'nicht_gefunden') nicht.push(e.name);
          arbeit.fertig++;
          continue;
        }
        pfad = v.wert;
        belegt.add(dateiName(pfad));
      }
      // Seite für Seite schreiben: Ein langes PDF liegt so nie ganz als Bilder im Speicher.
      let fehlt = false;
      const gelesen = await bilderAus(bereich, pfad, e.name, async (bild) => {
        const r = await bilderSchreiben(bereich, ordner, [bild]);
        namen.push(...r.namen);
        if (!r.namen.length) fehlt = true;
      });
      if (!gelesen || fehlt) nicht.push(e.name);
      if (!wahl.erledigt) gemerkt.push(e.name);
      arbeit.fertig++;
    }
    if (namen.length || gemerkt.length) {
      await mappeAendern(ordner, (m, ordnung) => merken(namen.length ? seitenEinfuegen(m, ordnung, namen, 'ordner') : m, gemerkt));
    }
    await mappen.laden(ordner);
  } finally {
    arbeitEnde();
  }
  const liste = nicht.join(', ');
  if (nicht.length) melden(wahl.erledigt ? A.nichtGelesenErledigt(liste, wahl.erledigt, nicht.length) : A.nichtGelesen(liste, nicht.length), 'fehler');
  if (namen.length) melden(A.uebernommen(namen.length), 'info');
  return namen.length;
}

/** Dateien, die liegen bleiben, in der Ablage der Mappe merken (nur, solange sie keinen Unterordner hat). */
function merken(m: MappeAngaben, namen: readonly string[]): MappeAngaben {
  if (!namen.length || !m.ablage || m.ablage.erledigt !== null) return m;
  return { ...m, ablage: { ...m.ablage, uebernommen: [...new Set([...m.ablage.uebernommen, ...namen])] } };
}

/** Legt den Unterordner "Erledigt" an, falls er fehlt; gibt die Namen darin zurück (null: ging nicht, ist gemeldet). */
async function erledigtVorbereiten(bereich: Arbeitsbereich, wahl: AblageWahl): Promise<Set<string> | null> {
  const ziel = verbinden(wahl.ordner, wahl.erledigt);
  const liste = await bereich.auflisten(ziel);
  if (liste.ok) return new Set(liste.wert.map((e) => e.name));
  if (liste.fehler.art === 'nicht_gefunden') {
    const neu = await bereich.ordnerAnlegen(ziel);
    if (neu.ok) return new Set();
    melden(fehlerText(neu.fehler, 'anlegen'), 'fehler');
    return null;
  }
  melden(fehlerText(liste.fehler, 'lesen'), 'fehler');
  return null;
}

/**
 * Gibt eine Datei der Ablage Bild für Bild an `jeBild`: ein Bild, wie es ist, ein PDF als JPEG je Seite.
 * false: Die Datei ließ sich nicht (ganz) lesen.
 */
async function bilderAus(bereich: Arbeitsbereich, pfad: RelPfad, name: string, jeBild: (bild: File) => Promise<void>): Promise<boolean> {
  const r = await bereich.leseBinaer(pfad);
  if (!r.ok) return false;
  const art = ablageArt(name);
  if (art === 'bild') {
    await jeBild(new File([r.wert.daten.slice()], name, { type: bildTyp(name) }));
    return true;
  }
  if (art !== 'pdf') return false;
  let pdf: Awaited<ReturnType<typeof vorschauOeffnen>> | null = null;
  try {
    pdf = await vorschauOeffnen(r.wert.daten);
    arbeit.gesamt += pdf.seiten - 1;
    const stamm = name.replace(/\.pdf$/i, '');
    for (let n = 1; n <= pdf.seiten; n++) {
      const masse = await pdf.masse(n);
      const { breite, hoehe } = pdfPixel(masse.breite, masse.hoehe);
      const daten = await pdf.alsJpeg(n, breite, hoehe, ABLAGE.pdfGuete);
      await jeBild(new File([daten.slice()], `${stamm}-${n}.jpg`, { type: 'image/jpeg' }));
      if (n < pdf.seiten) arbeit.fertig++;
    }
    return true;
  } catch {
    return false;
  } finally {
    pdf?.freigeben();
  }
}
