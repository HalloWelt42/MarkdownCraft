/**
 * Handlungen eines Hefts (Stufe 4), gemeinsam für Übersicht und Schreibseite: Heft anlegen, Seite einfügen,
 * verschieben und in den Papierkorb legen. Alles läuft über den Arbeitsbereich und die Ablage, also über jeden Speicher.
 *
 * `heft.json` wird gelesen, geändert und mit dem gelesenen Stand geschrieben (`erwartet`); hat ein anderes Gerät die
 * Datei inzwischen geändert, wird einmal neu gelesen und neu angewandt. Eine `heft.json`, die sich nicht lesen lässt,
 * überschreibt MarkdownCraft nie: Dann bleiben Einfügen und Umstellen mit einer Meldung aus. Den Papierkorb einer Seite
 * bestätigt eine Nachfrage mit Bild der Seite und Folgenvorschau; nichts wird ohne Auftrag gelöscht.
 */
import type { RelPfad } from '../../ablage/schnittstelle';
import { blattSchreiben } from '../../handschrift/format/svg';
import { heftLesen, heftNeu, heftSchreiben, neuerSeitenName, ohneSeite, seiteAnStelle, seiteNeu, type HeftAngaben, type HeftWahl } from '../../handschrift/heft';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { heftImOrdner, type HeftEintrag } from '../../kern/handschrift';
import { dateiName, verbinden } from '../../kern/pfade';
import { T } from '../../texte/huelle';
import * as aktion from '../dienste/aktionen';
import { freigeben } from '../dienste/verlassen';
import { handschriftAusDatei } from '../logik/adresse';
import { fehlerText } from '../logik/fehler';
import { bestaetigen } from '../zustand/dialoge.svelte';
import { melden } from '../zustand/meldungen.svelte';
import { wurzelId } from './dienst';
import { heftDatei, hefte } from './hefte.svelte';
import { vorschauen } from './vorschauen.svelte';

// ---------- heft.json ändern ----------

/**
 * Liest `heft.json`, wendet `aendern` auf Angaben und wirksame Reihenfolge an und schreibt mit dem gelesenen Stand.
 * Liefert die neuen Angaben oder null (Meldung schon gezeigt).
 */
async function heftAendern(ordner: RelPfad, aendern: (h: HeftAngaben, ordnung: string[]) => HeftAngaben): Promise<HeftAngaben | null> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return null;
  const datei = heftDatei(ordner);
  for (let versuch = 0; versuch < 2; versuch++) {
    const r = await bereich.leseText(datei);
    if (!r.ok) {
      melden(fehlerText(r.fehler, 'speichern'), 'fehler');
      return null;
    }
    const h = heftLesen(r.wert.text);
    if (!h.ok) {
      melden(T.handschrift.heftUnlesbar(dateiName(ordner)), 'fehler');
      return null;
    }
    const heft = heftImOrdner(arbeitsbereich.zustand.baum, ordner);
    const ordnung = heft ? hefte.seitenNamen(heft, h.heft) : h.heft.seiten;
    const neu = aendern(h.heft, ordnung);
    const text = heftSchreiben(neu);
    const w = await bereich.schreibeText(datei, text, { erwartet: r.wert.fassung, basisText: r.wert.text });
    if (w.ok) {
      // Hat der Dienst Änderungen anderer Geräte eingearbeitet, gilt sein Text.
      const gilt = w.wert.text && w.wert.text !== text ? heftLesen(w.wert.text) : { ok: true as const, heft: neu };
      const angaben = gilt.ok ? gilt.heft : neu;
      hefte.setzen(ordner, angaben, w.wert);
      return angaben;
    }
    if (w.fehler.art !== 'konflikt') {
      melden(fehlerText(w.fehler, 'speichern'), 'fehler');
      return null;
    }
  }
  melden(T.handschrift.heftGeaendert, 'fehler');
  return null;
}

// ---------- Anlegen ----------

/** Neues Heft mit einer ersten Seite in `Handschrift/`; die Seite öffnet gleich auf der Schreibseite. */
export async function heftAnlegen(titel: string, wahl: HeftWahl): Promise<boolean> {
  const bereich = arbeitsbereich.zustand.bereich;
  const wurzel = await wurzelId();
  if (!bereich || !wurzel) return false;
  const ordner = await arbeitsbereich.ordnerAnlegen(wurzel, titel.trim() || T.handschrift.heftName, 'heft');
  if (!ordner.ok) {
    melden(fehlerText(ordner.fehler, 'anlegen'), 'fehler');
    return false;
  }
  const angaben = heftNeu(wahl);
  const name = neuerSeitenName();
  const seite = verbinden(ordner.wert, name);
  const s = await bereich.schreibeText(seite, blattSchreiben(seiteNeu(angaben)), { neu: true });
  const h = s.ok ? await bereich.schreibeText(heftDatei(ordner.wert), heftSchreiben({ ...angaben, seiten: [name] }), { neu: true }) : s;
  await arbeitsbereich.neuLaden();
  if (!h.ok) {
    melden(fehlerText(h.fehler, 'anlegen'), 'fehler');
    return false;
  }
  hefte.setzen(ordner.wert, { ...angaben, seiten: [name] }, h.wert);
  return aktion.seiteOeffnen(seite);
}

// ---------- Öffnen ----------

/** Ein Heft der Übersicht öffnet mit seiner ersten Seite; ohne Seiten zeigt es seine Seitenübersicht. */
export function heftEintragOeffnen(heft: HeftEintrag): Promise<boolean> {
  return aktion.heftOeffnen(heft.ordner, 1);
}

/** Seitenübersicht eines Hefts (`~handschrift/<Heft>`). */
export function seitenuebersicht(heft: Pick<HeftEintrag, 'ordner'>): Promise<boolean> {
  return aktion.handschriftOeffnen(handschriftAusDatei(heft.ordner));
}

/** Blättern im Heft der offenen Seite: nächste (1) oder vorige (-1) Seite. */
export async function blaettern(datei: RelPfad, richtung: 1 | -1): Promise<void> {
  const u = hefte.umgebung(datei);
  const ziel = u?.seiten[u.index + richtung];
  if (ziel) await aktion.seiteOeffnen(ziel.datei);
}

// ---------- Seiten einfügen, verschieben, wegwerfen ----------

/** Neue leere Seite an Stelle `index` (0 vorn) im Format und Papier des Hefts; sie öffnet gleich. */
export async function seiteEinfuegen(ordner: RelPfad, index: number): Promise<boolean> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return false;
  const gelesen = await hefte.laden(ordner);
  if (!gelesen) {
    melden(T.handschrift.heftUnlesbar(dateiName(ordner)), 'fehler');
    return false;
  }
  const name = neuerSeitenName();
  const datei = verbinden(ordner, name);
  const s = await bereich.schreibeText(datei, blattSchreiben(seiteNeu(gelesen)), { neu: true });
  if (!s.ok) {
    melden(fehlerText(s.fehler, 'anlegen'), 'fehler');
    return false;
  }
  await arbeitsbereich.neuLaden();
  // Scheitert die Reihenfolge, steht die neue Seite hinten (nicht genannte Seiten stehen am Ende) und bleibt erhalten.
  await heftAendern(ordner, (h, ordnung) => seiteAnStelle(h, ordnung, name, index));
  return aktion.seiteOeffnen(datei);
}

/** Seite `datei` an Stelle `nach` (0 vorn); mit `melden` sagt eine Meldung die neue Seitenzahl. */
export async function seiteVerschieben(datei: RelPfad, nach: number, mitMeldung = false): Promise<boolean> {
  const u = hefte.umgebung(datei);
  if (!u) return false;
  const ziel = Math.max(0, Math.min(nach, u.seiten.length - 1));
  if (ziel === u.index) return false;
  const name = dateiName(datei);
  const neu = await heftAendern(u.heft.ordner, (h, ordnung) => seiteAnStelle(h, ordnung, name, ziel));
  if (neu && mitMeldung) melden(T.handschrift.seiteVerschoben(ziel + 1), 'info');
  return !!neu;
}

/**
 * Seite in den Papierkorb, nach Bestätigung mit Bild der Seite und Folgenvorschau. Ist sie offen, wird sie danach
 * freigegeben und gesichert und die nächste Seite (am Ende die vorige) geöffnet, beim letzten Blatt die Seitenübersicht.
 */
export async function seiteWegwerfen(datei: RelPfad): Promise<boolean> {
  const offen = dokumente.zustand.aktuell?.pfad === datei;
  // Das Bild zeigt den gesicherten Stand; mit automatischem Speichern gehört das Neueste dazu.
  if (offen) await dokumente.sichernWennAutomatisch();
  const u = hefte.umgebung(datei);
  const bereich = arbeitsbereich.zustand.bereich;
  if (!u || !bereich) return false;
  const nummer = u.index + 1;
  const bild = await vorschauen.laden(datei);
  const folgen = arbeitsbereich.folgenPapierkorb(datei);
  const ort = bereich.faehigkeiten.papierkorb === 'system' ? T.papierkorb.textSystem : T.papierkorb.textEigen;
  const ja = await bestaetigen({
    titel: T.handschrift.seiteFrage(nummer, u.heft.titel),
    text: [T.handschrift.seiteText(u.seiten.length - nummer), ort].filter(Boolean).join(' '),
    knopf: T.papierkorb.knopf,
    gefahr: true,
    ...(bild?.svg ? { bild: { svg: bild.svg, beschriftung: T.handschrift.heftSeite(u.heft.titel, nummer) } } : {}),
    angaben: [
      { name: T.handschrift.heftAngabe, wert: u.heft.titel },
      { name: T.handschrift.seiteAngabe, wert: T.handschrift.stelle(nummer, u.seiten.length) },
      { name: T.handschrift.dateiAngabe, wert: datei },
    ],
    folgen,
    verweisArt: 'leer',
  });
  if (!ja) return false;
  // Erst alle Rückfragen (Papierkorb, dann Ungespeichertes), dann verwerfen: Wer abbricht, verliert nichts.
  if (offen) {
    if (!(await freigeben('loeschen'))) return false;
    await dokumente.sichernWennAutomatisch();
    const danach = u.seiten[u.index + 1] ?? u.seiten[u.index - 1];
    if (danach) await aktion.seiteOeffnen(danach.datei);
    else await seitenuebersicht(u.heft);
  }
  const r = await arbeitsbereich.inPapierkorb(datei);
  if (!r.ok) {
    melden(fehlerText(r.fehler, 'papierkorb'), 'fehler');
    return false;
  }
  await heftAendern(u.heft.ordner, (h, ordnung) => ohneSeite(h, ordnung, dateiName(datei)));
  melden(T.handschrift.seiteImPapierkorb(nummer), 'info');
  return true;
}
