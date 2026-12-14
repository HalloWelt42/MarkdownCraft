/**
 * Ganze Bereiche löschen und zurückholen, ein Ablauf für Startseite und Wechsler:
 *
 * 1. Ist der Bereich offen, erst speichern.
 * 2. Folgenvorschau holen (Ort, Umfang, alle Pfade, was außerhalb mitgeht) und ausdrücklich bestätigen lassen.
 * 3. Ist der Bereich offen, ihn schließen; dann in den Papierkorb seines Speichers, nur im Stand der Vorschau. Hat er
 *    sich seitdem geändert, kommt die neue Vorschau.
 *
 * Nie endgültig: Cloud und NAS leert MarkdownCraft nie, die App legt in den Papierkorb des Systems. Nur der Papierkorb im
 * Browser leert sich, und nur von Hand mit eigener Folgenvorschau. Wird ein offener Bereich anderswo gelöscht, meldet
 * das Gerät es in Klartext und geht zur Startseite; Ungesendetes bleibt im Gerät.
 */
import type { BereichFolgen, BereichImPapierkorb, BereichVerschwunden, SpeicherEintrag } from '../../ablage/schnittstelle';
import { UNGESENDET } from '../../ablage/schnittstelle';
import { KEINE_VERBINDUNG } from '../../ablage/zentral-dienst';
import { umfangAus } from '../../ablage/bereich-folgen';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { ereignisse } from '../../kern/ereignisse';
import { ablageFehlerMeldung } from '../../texte/kern';
import { T } from '../../texte/huelle';
import { groesseText } from '../../texte/editor-medien';
import { fehlerText, type Vorgang } from '../logik/fehler';
import { wannText } from '../logik/text';
import { bestaetigen, type BestaetigungsAnfrage } from '../zustand/dialoge.svelte';
import { melden } from '../zustand/meldungen.svelte';
import { sitzung } from '../zustand/sitzung.svelte';
import { LOKAL, speicherRegister } from './ablage';
import { bereichSchliessen } from './aktionen';
import { speicherwahl } from './speicherwahl.svelte';
import { sprache } from '../../sprachen/sprachen';
import { enthaeltKalender, geschuetzt } from '../kalender/schutz';

const P = T.bereichPapierkorb;

function fehlerZeigen(fehler: { art: Parameters<typeof fehlerText>[0]['art']; ursache?: string }, vorgang: Vorgang): void {
  if (fehler.ursache === UNGESENDET) melden(P.ungesendet, 'info');
  else if (fehler.ursache === KEINE_VERBINDUNG) melden(ablageFehlerMeldung(fehler), 'fehler');
  else if (fehler.art !== 'abgebrochen') melden(fehlerText(fehler, vorgang), 'fehler');
}

/** Lässt sich dieser Bereich hier in den Papierkorb legen (eigener Bereich, Speicher kann es, Speicher erreichbar)? */
export function kannInPapierkorb(speicher: SpeicherEintrag, eigen: boolean): boolean {
  return eigen && !!speicher.ablage.bereichFolgen && !!speicher.ablage.bereichInPapierkorb && speicher.erreichbar;
}

/** Die Folgenvorschau als Bestätigung: Angaben oben, alle Pfade, was außerhalb mitgeht. */
export function vorschauAus(speicher: SpeicherEintrag, f: BereichFolgen): BestaetigungsAnfrage {
  const umfang = umfangAus(f.eintraege);
  const text = {
    cloud: () => P.text.cloud(speicher.name),
    ordner: () => P.text.ordner(speicher.name, f.papierkorb.ort ?? speicher.name),
    browser: () => P.text.browser(speicher.name),
    system: () => P.text.system,
  }[f.papierkorb.art]();
  const abschnitte: NonNullable<BestaetigungsAnfrage['abschnitte']> = [];
  if (f.mitgenommen.length > 0 || f.verborgen > 0) {
    abschnitte.push({
      titel: P.mitgenommen,
      symbol: 'fa-solid fa-link',
      eintraege: f.mitgenommen.map((m) => (m.art === 'begleiter' ? P.begleiter(m.pfad) : m.pfad)),
      zusatz: f.verborgen > 0 ? P.verborgen(f.verborgen) : undefined,
    });
  }
  return {
    titel: P.frage(f.name),
    text,
    knopf: P.knopf,
    gefahr: true,
    angaben: [
      { name: P.angaben.speicher, wert: speicher.name },
      { name: P.angaben.ort, wert: f.ort ?? P.ortBrowser },
      { name: P.angaben.umfang, wert: P.umfang(umfang, groesseText(umfang.groesse)) },
      { name: P.angaben.dazu, wert: P.dazu },
    ],
    folgen: { dateien: f.eintraege.map((e) => e.pfad).sort((a, b) => a.localeCompare(b, sprache())), verweise: [] },
    abschnitte,
  };
}

function istOffen(speicher: SpeicherEintrag, id: string): boolean {
  return arbeitsbereich.zustand.bereich?.id === id && (sitzung.speicher ?? LOKAL) === speicher.id;
}

/** Legt einen eigenen Bereich nach Folgenvorschau und ausdrücklicher Bestätigung in den Papierkorb seines Speichers. */
export async function bereichInPapierkorb(speicher: SpeicherEintrag, zeile: { id: string; name: string }): Promise<boolean> {
  const quelle = speicher.ablage;
  if (!quelle.bereichFolgen || !quelle.bereichInPapierkorb) return false;
  if (istOffen(speicher, zeile.id)) await dokumente.jetztSpeichern();
  let veraltet = false;
  for (;;) {
    const folgen = await quelle.bereichFolgen(zeile.id);
    if (!folgen.ok) {
      fehlerZeigen(folgen.fehler, 'bereichPapierkorb');
      return false;
    }
    const vorschau = geschuetzt(vorschauAus(speicher, folgen.wert), enthaeltKalender(folgen.wert.eintraege.map((e) => e.pfad)), folgen.wert.name, false);
    if (!vorschau || !(await bestaetigen(veraltet ? { ...vorschau, hinweis: P.veraltet } : vorschau))) return false;
    if (istOffen(speicher, zeile.id) && !(await bereichSchliessen())) return false;
    const r = await quelle.bereichInPapierkorb(zeile.id, folgen.wert.stand);
    if (!r.ok && r.fehler.art === 'konflikt') {
      veraltet = true; // im neuen Dialog gesagt: eine Meldung läge auf dem Telefon über seinen Knöpfen
      continue;
    }
    await speicherwahl.laden();
    if (!r.ok) {
      fehlerZeigen(r.fehler, 'bereichPapierkorb');
      return false;
    }
    const system = folgen.wert.papierkorb.art === 'system';
    melden(system ? P.erledigtSystem(r.wert.name) : P.erledigt(r.wert.name, speicher.name), 'erfolg');
    return true;
  }
}

export async function bereichWiederherstellen(speicher: SpeicherEintrag, eintrag: BereichImPapierkorb): Promise<boolean> {
  const quelle = speicher.ablage;
  if (!quelle.bereichWiederherstellen) return false;
  const r = await quelle.bereichWiederherstellen(eintrag.id);
  await speicherwahl.laden();
  if (!r.ok) {
    fehlerZeigen(r.fehler, 'wiederherstellen');
    return false;
  }
  melden(r.wert.name === eintrag.name ? P.wiederDa(eintrag.name) : P.wiederDaAls(eintrag.name, r.wert.name), 'erfolg');
  return true;
}

/** Namen für die Vorschau, je Bereich genau einer: Gleichnamige bekommen die Zeit des Löschens dazu. */
function vorschauNamen(liste: BereichImPapierkorb[]): string[] {
  const anzahl = new Map<string, number>();
  for (const b of liste) anzahl.set(b.name, (anzahl.get(b.name) ?? 0) + 1);
  const vergeben = new Set<string>();
  return liste.map((b) => {
    let name = (anzahl.get(b.name) ?? 0) > 1 ? `${b.name} (${P.geloescht(wannText(b.geloescht))})` : b.name;
    for (let n = 2; vergeben.has(name); n++) name = `${b.name} (${n})`;
    vergeben.add(name);
    return name;
  });
}

/**
 * Folgenvorschau des endgültigen Leerens: Speicher, Ort und Umfang, dann je Bereich alle Pfade, die verloren gehen.
 * Lässt sich ein Inhalt nicht lesen, steht der Bereich trotzdem in der Liste (ohne Pfade).
 */
export async function leerenVorschau(speicher: SpeicherEintrag, betroffen: BereichImPapierkorb[]): Promise<BestaetigungsAnfrage> {
  const quelle = speicher.ablage;
  const inhalte = await Promise.all(
    betroffen.map(async (b) => {
      const r = await quelle.bereichPapierkorbInhalt?.(b.id).catch(() => undefined);
      return r?.ok ? r.wert : [];
    }),
  );
  const namen = vorschauNamen(betroffen);
  const umfang = umfangAus(inhalte.flat());
  return {
    titel: P.leerenFrage(betroffen.length),
    text: P.leerenText,
    knopf: P.leerenKnopf,
    gefahr: true,
    angaben: [
      { name: P.angaben.speicher, wert: speicher.name },
      { name: P.angaben.ort, wert: P.ortBrowser },
      { name: P.angaben.umfang, wert: P.umfang(umfang, groesseText(umfang.groesse)) },
    ],
    abschnitte: betroffen.map((_, i) => ({
      titel: namen[i],
      symbol: 'fa-regular fa-file-lines',
      eintraege: inhalte[i].map((e) => e.pfad).sort((a, b) => a.localeCompare(b, sprache())),
    })),
  };
}

/** Leert den Papierkorb endgültig, wo MarkdownCraft ihn selbst führt (Browser): genau die Bereiche der Vorschau. */
export async function papierkorbLeeren(speicher: SpeicherEintrag, betroffen: BereichImPapierkorb[]): Promise<boolean> {
  const quelle = speicher.ablage;
  if (!quelle.bereichEndgueltigLoeschen || betroffen.length === 0) return false;
  const vorschau = await leerenVorschau(speicher, betroffen);
  const pfade = (vorschau.abschnitte ?? []).flatMap((a) => a.eintraege);
  const anfrage = geschuetzt(vorschau, enthaeltKalender(pfade), betroffen.map((b) => b.name).join(', '), false);
  if (!anfrage || !(await bestaetigen(anfrage))) return false;
  const r = await quelle.bereichEndgueltigLoeschen(betroffen.map((b) => b.id));
  await speicherwahl.laden();
  if (!r.ok) {
    fehlerZeigen(r.fehler, 'loeschen');
    return false;
  }
  melden(P.geleert(r.wert), 'erfolg');
  return true;
}

// ---- Offener Bereich verschwindet (auf einem anderen Gerät oder von außen gelöscht) ----

/** Meldung in Klartext, wenn der offene Bereich anderswo gelöscht wurde. */
export function verschwundenText(info: BereichVerschwunden, speicher: string): string {
  const grund = info.imPapierkorb ? P.weg.papierkorb(info.name, speicher) : P.weg.aussen(info.name, speicher);
  return info.ungesendet > 0 ? `${grund} ${P.weg.ungesendet(info.ungesendet, info.imPapierkorb)}` : grund;
}

let verschwindenAbmelden: (() => void) | null = null;

ereignisse.an('bereichGeoeffnet', ({ bereich }) => {
  verschwindenAbmelden?.();
  verschwindenAbmelden =
    bereich.beiVerschwinden?.((info) => {
      if (arbeitsbereich.zustand.bereich !== bereich) return;
      const speicher = speicherRegister.nach(sitzung.speicher ?? LOKAL)?.name ?? '';
      melden(verschwundenText(info, speicher), 'info');
      void bereichSchliessen().then(() => speicherwahl.laden());
    }) ?? null;
});

ereignisse.an('bereichGeschlossen', () => {
  verschwindenAbmelden?.();
  verschwindenAbmelden = null;
});
