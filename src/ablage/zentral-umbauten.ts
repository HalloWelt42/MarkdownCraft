/**
 * Umbauten der Ablage "zentral", die ohne Netz warten: vormerken, je Handlung zeigen und nach einem
 * Zusammenstoß lösen. Die Regeln (Projektion, Reihenfolge, Namen, welche Wahl es gibt) stehen in `zentral-umbau.ts`,
 * Reihenfolge und Senden im Ausgang. Hier wird nur der Ausgang umgeschrieben, nie etwas beim Dienst gelöscht.
 *
 * Wahl nach einem Zusammenstoß:
 * - Unter neuem Namen: alle Ziele der Handlung bekommen denselben freien Zusatz ("Einkauf 2"), alles Spätere, das dort
 *   liegt, zieht mit.
 * - Verwerfen: die Umbauten der Handlung entfallen. Was danach am Ziel entstand, kommt an den alten Ort zurück (Ziel
 *   belegt, Name ungültig, Zurücknehmen) oder dorthin, wo die Quelle inzwischen ist (anderes Gerät hat verschoben); liegt
 *   die Quelle im Papierkorb, bleibt es am Ziel und kommt dort als Neues an.
 * - Trotzdem: vom neuen Ort der Quelle aus (anderes Gerät hat verschoben) bzw. ohne die Bedingung (Papierkorb trotz
 *   fremder Änderung).
 * - Behalten: der Papierkorb entfällt.
 * - Zusammenführen (neue Seite, deren Name inzwischen vergeben ist): der Text des Dienstes und dahinter der eigene.
 * - Wiederholen: noch einmal so senden.
 */
import { gut, schlecht, type Ergebnis, type RelPfad, type Vorgang } from './schnittstelle';
import { Getrennt, type DienstEintrag, type SyncDienst } from './zentral-dienst';
import type { Ausgang, AusgangKasten } from './zentral-ausgang';
import { textAusDaten, type AusgangEintrag, type Umbau, type Zusammenstoss } from './zentral-zwischenspeicher';
import {
  belegtIn,
  eintragAbbilden,
  erwartetUnter,
  freierZusatz,
  gruppen,
  mitZusatz,
  nurImGeraet,
  projizieren,
  wahlen,
  zieleVon,
  type Gruppe,
  type Projektion,
  type Umzug,
  type Wahl,
} from './zentral-umbau';
import { dateiName, dateinameAusTitel, elternPfad, endung, istHandschrift, istSeitenDatei, liegtIn, ohneEndung, verbinden } from '../kern/pfade';
import { KERN_TEXTE } from '../texte/kern';

export type UmbauAktion =
  | { aktion: 'ordner'; pfad: RelPfad }
  | { aktion: 'verschieben' | 'kopieren'; pfad: RelPfad; ziel: RelPfad }
  | { aktion: 'papierkorb'; pfad: RelPfad };

/** Eine wartende Handlung, wie die Oberfläche sie zeigt. */
export interface WartenderUmbau {
  vorgang: Vorgang;
  zusammenstoss?: Zusammenstoss;
  wahlen: Wahl[];
}

/** Was eine Wahl für Seiten und Links heißt: Pfade, die anders liegen als vorgemerkt (der Datenkern zieht Links nach). */
export interface Gewaehlt {
  vorgang: Vorgang;
  wahl: Wahl;
  umzuege: Umzug[];
}

export interface UmbautenOptionen {
  ausgang: Ausgang;
  dienst: SyncDienst;
  /** Zuletzt bekannter Baum eines Bereichs im Gerät; null, wenn keiner da ist. */
  baumImGeraet(bereich: string): Promise<DienstEintrag[] | null>;
}

export class Umbauten {
  constructor(private readonly o: UmbautenOptionen) {
    o.ausgang.zusammenstossErgaenzen = (e, z) => this.ergaenzen(e, z);
  }

  /**
   * Merkt einen Umbau vor. Fehlt die Quelle oder ist das Ziel belegt (so, wie das Gerät den Bereich sieht), kommt der
   * Fehler wie von jeder Ablage. Ist alles unter der Quelle nur im Gerät entstanden (neue Seite, neuer Ordner) und nichts
   * davon unterwegs, ziehen die Einträge selbst um, statt dass beim Dienst etwas verschoben wird.
   */
  async vormerken(bereich: string, a: UmbauAktion, mehr: { vorgang?: Vorgang; seit?: number; nurLeer?: boolean }): Promise<Ergebnis<void>> {
    const baum = await this.o.baumImGeraet(bereich);
    if (!baum) return schlecht('abgebrochen', a.pfad, 'kein Baum im Gerät');
    return this.o.ausgang.sofortUmbauen(bereich, (k) => {
      const liste = k.eintraege();
      const m = projizieren(baum, liste);
      if (a.aktion === 'ordner') {
        if (belegtIn(m, a.pfad)) return schlecht('existiert_schon', a.pfad);
      } else if (!m.has(a.pfad)) return schlecht('nicht_gefunden', a.pfad);
      if (a.aktion === 'verschieben' || a.aktion === 'kopieren') {
        if (belegtIn(m, a.ziel) && a.ziel.toLowerCase() !== a.pfad.toLowerCase()) return schlecht('existiert_schon', a.ziel);
        const unterwegs = liste.some((e) => liegtIn(e.pfad, a.pfad) && this.o.ausgang.inFlug(e));
        if (a.aktion === 'verschieben' && nurImGeraet(m, a.pfad) && !unterwegs) {
          for (const e of liste) {
            const neu = eintragAbbilden(e, [{ alt: a.pfad, neu: a.ziel }]);
            if (JSON.stringify(neu) !== JSON.stringify(e)) k.ersetzen(e, neu);
          }
          return gut(undefined);
        }
      }
      const umbau: Umbau =
        a.aktion === 'papierkorb'
          ? { aktion: 'papierkorb', seit: mehr.seit, erwartet: erwartetUnter(m, a.pfad), ...(mehr.nurLeer ? { nurLeer: true } : {}) }
          : a.aktion === 'ordner'
            ? { aktion: 'ordner', seit: mehr.seit }
            : { aktion: a.aktion, ziel: a.ziel, seit: mehr.seit };
      k.anhaengen({ bereich, pfad: a.pfad, art: 'umbau', umbau, ...(mehr.vorgang ? { vorgang: mehr.vorgang } : {}) });
      return gut(undefined);
    });
  }

  /** Wartende Handlungen eines Bereichs mit ihrer Wahl, älteste zuerst. */
  wartend(bereich: string): WartenderUmbau[] {
    const alle = this.o.ausgang.liste(bereich);
    return gruppen(alle).map((g) => ({ vorgang: anzeigeVorgang(g), ...(g.zusammenstoss ? { zusammenstoss: g.zusammenstoss } : {}), wahlen: wahlen(g, alle) }));
  }

  /** Führt eine Wahl für eine Handlung aus; liefert, was der Datenkern an Links und Listen nachziehen muss. */
  async waehlen(bereich: string, vorgangId: string, wahl: Wahl): Promise<Ergebnis<Gewaehlt>> {
    const vorher = gruppen(this.o.ausgang.liste(bereich)).find((g) => g.vorgang.id === vorgangId);
    if (!vorher) return schlecht('nicht_gefunden');
    // Was nur mit Netz geht, vorab: frischer Baum für neue Namen, Text des Dienstes zum Zusammenführen.
    let frisch: DienstEintrag[] | undefined;
    let fremd: { text: string; fassung: string } | undefined;
    try {
      if (wahl === 'neuer_name') {
        const b = await this.o.dienst.baum(bereich);
        if (!b.ok) return b;
        frisch = b.wert;
      }
      if (wahl === 'zusammenfuehren') {
        const t = vorher.eintraege.find((e) => e.art === 'text');
        const r = t ? await this.o.dienst.datei(bereich, t.pfad) : undefined;
        if (!r?.ok) return r ?? schlecht('nicht_gefunden');
        if (!r.wert.unveraendert) fremd = { text: textAusDaten(r.wert.daten), fassung: r.wert.fassung };
      }
    } catch (fehler) {
      if (fehler instanceof Getrennt) return schlecht('abgebrochen', undefined, 'keine_verbindung');
      throw fehler;
    }
    const baum = frisch ?? (await this.o.baumImGeraet(bereich)) ?? [];
    return this.o.ausgang.umbauen(bereich, (k) => {
      const alle = k.eintraege();
      const g = gruppen(alle).find((x) => x.vorgang.id === vorgangId);
      if (!g || !wahlen(g, alle).includes(wahl)) return schlecht<Gewaehlt>('abgebrochen');
      const umzuege = this.ausfuehren(k, g, alle, wahl, { baum, frisch, fremd });
      return gut({ vorgang: g.vorgang, wahl, umzuege });
    });
  }

  private ausfuehren(
    k: AusgangKasten,
    g: Gruppe,
    alle: AusgangEintrag[],
    wahl: Wahl,
    vorab: { baum: DienstEintrag[]; frisch?: DienstEintrag[]; fremd?: { text: string; fassung: string } },
  ): Umzug[] {
    const eigene = new Set(g.eintraege);
    const erste = Math.min(...g.eintraege.map((e) => e.folge ?? 0));
    const spaeter = alle.filter((e) => !eigene.has(e) && (e.folge ?? 0) > erste);
    const ohneZusammenstoss = (e: AusgangEintrag): AusgangEintrag => ({ ...e, zusammenstoss: undefined });
    const spaeterUmschreiben = (umzuege: Umzug[]) => {
      for (const e of spaeter) {
        const neu = eintragAbbilden(e, umzuege);
        if (JSON.stringify(neu) !== JSON.stringify(e)) k.ersetzen(e, neu);
      }
    };
    const z = g.zusammenstoss;
    switch (wahl) {
      case 'wiederholen':
        for (const e of g.eintraege) if (e.zusammenstoss) k.ersetzen(e, ohneZusammenstoss(e));
        return [];
      case 'neuer_name': {
        const m = projizieren(vorab.baum, alle);
        const umzuege = neueZiele(g, m, vorab.frisch ?? vorab.baum);
        for (const e of g.eintraege) k.ersetzen(e, ohneZusammenstoss(zielAbbilden(e, umzuege)));
        spaeterUmschreiben(umzuege);
        return umzuege;
      }
      case 'verwerfen': {
        const umzuege = z?.art === 'quelle_weg' ? (z.verbleib?.art === 'verschoben' ? zumVerbleib(g, z.pfad, z.verbleib.pfad) : []) : zurueck(g);
        for (const e of g.eintraege) k.entfernen(e);
        spaeterUmschreiben(umzuege);
        return umzuege;
      }
      case 'trotzdem': {
        const verbleib = z?.art === 'quelle_weg' && z.verbleib?.art === 'verschoben' ? z.verbleib.pfad : undefined;
        for (const e of g.eintraege) {
          const u = e.umbau;
          let neu = ohneZusammenstoss(e);
          if (verbleib && z) neu = { ...neu, pfad: quelleNachVerbleib(e.pfad, z.pfad, verbleib) };
          if (u?.aktion === 'papierkorb') neu = { ...neu, umbau: { ...u, erwartet: undefined } };
          k.ersetzen(e, neu);
        }
        return [];
      }
      case 'behalten':
        for (const e of g.eintraege) k.entfernen(e);
        return [];
      case 'zusammenfuehren': {
        const t = g.eintraege.find((e) => e.art === 'text');
        if (!t) return [];
        const fremd = vorab.fremd;
        const eigen = t.text ?? '';
        // Enthält einer den anderen schon ganz (etwa die eigene Seite, deren Antwort verloren ging, und Weitergeschriebenes),
        // gilt der längere; sonst der Text des Dienstes und dahinter der eigene.
        const text = !fremd || fremd.text.includes(eigen) ? (fremd?.text ?? eigen) : eigen.includes(fremd.text) ? eigen : `${fremd.text.replace(/\s+$/, '')}\n\n${eigen}`;
        k.ersetzen(t, { ...ohneZusammenstoss(t), text, basis: fremd?.fassung, basisText: fremd?.text, nurAnlegen: undefined });
        return [];
      }
    }
  }

  /** Ergänzt einen Zusammenstoß um den Namen, den "Unter neuem Namen" nähme (frischer Baum des Dienstes). */
  private async ergaenzen(e: AusgangEintrag, z: Zusammenstoss): Promise<Zusammenstoss> {
    if (z.art !== 'ziel_belegt' && z.art !== 'name_ungueltig') return z;
    const b = await this.o.dienst.baum(e.bereich);
    if (!b.ok) return z;
    const alle = this.o.ausgang.liste(e.bereich);
    const g = gruppen(alle).find((x) => x.eintraege.includes(e)) ?? { vorgang: { id: '', art: 'seite', titel: '' }, eintraege: [e] };
    const umzuege = neueZiele({ ...g, zusammenstoss: z }, projizieren(b.wert, alle), b.wert);
    const vorschlag = umzuege.find((u) => u.alt === z.pfad)?.neu ?? umzuege[0]?.neu;
    return vorschlag ? { ...z, vorschlag } : z;
  }
}

/** Anzeige einer Handlung: bei einer neuen Seite oder Notiz der Name, den sie im Gerät gerade trägt. */
function anzeigeVorgang(g: Gruppe): Vorgang {
  const text = g.eintraege.find((e) => e.art !== 'umbau');
  return text ? { ...g.vorgang, titel: ohneEndung(dateiName(text.pfad)) } : g.vorgang;
}

/** Neue Ziele für "Unter neuem Namen": derselbe freie Zusatz für alle; bei ungültigem Namen zuerst bereinigt. */
function neueZiele(g: Gruppe, m: Projektion, dienst: readonly DienstEintrag[]): Umzug[] {
  const ordner = new Set(dienst.filter((e) => e.art === 'ordner').map((e) => e.pfad));
  const istOrdner = (p: RelPfad) => ordner.has(p) || m.get(p)?.art === 'ordner';
  const beimDienst = new Set(dienst.map((e) => e.pfad.toLowerCase()));
  const belegt = (p: RelPfad) => beimDienst.has(p.toLowerCase()) || belegtIn(m, p);
  let ziele = zieleVon(g, istOrdner);
  if (g.zusammenstoss?.art === 'name_ungueltig') {
    const bereinigt = ziele.map((z) => ({ ...z, pfad: bereinigterName(z.pfad, z.ordner) }));
    if (bereinigt.every((b, i) => b.pfad !== ziele[i].pfad && !belegt(b.pfad))) return ziele.map((z, i) => ({ alt: z.pfad, neu: bereinigt[i].pfad }));
    const n = freierZusatz(bereinigt, belegt);
    return ziele.map((z, i) => ({ alt: z.pfad, neu: mitZusatz(bereinigt[i].pfad, n, z.ordner) }));
  }
  ziele = ziele.filter((z, i) => ziele.findIndex((x) => x.pfad === z.pfad) === i);
  const n = freierZusatz(ziele, belegt);
  return ziele.map((z) => ({ alt: z.pfad, neu: mitZusatz(z.pfad, n, z.ordner) }));
}

function bereinigterName(pfad: RelPfad, ordner: boolean): RelPfad {
  const name = dateiName(pfad);
  const e = ordner ? '' : endung(name);
  const stamm = ordner ? name : ohneEndung(name);
  return verbinden(elternPfad(pfad), dateinameAusTitel(stamm, KERN_TEXTE.ohneTitel) + (e ? name.slice(name.length - e.length) : ''));
}

/** Ziel (oder neue Datei, neuer Ordner) eines Eintrags der Handlung nach den neuen Namen; die Quelle bleibt. */
function zielAbbilden(e: AusgangEintrag, umzuege: Umzug[]): AusgangEintrag {
  const u = e.umbau;
  if (u && 'ziel' in u) return { ...e, umbau: { ...u, ziel: eintragAbbilden({ ...e, pfad: u.ziel }, umzuege).pfad } };
  return eintragAbbilden(e, umzuege);
}

/**
 * Umzug einer Datei; bei einer Seite auch ihr Ordner für Unterseiten (gleicher Name ohne Endung), denn eine Unterseite,
 * die erst danach am Ziel entstand, gehört zu ihr.
 */
function mitUnterseiten(alt: RelPfad, neu: RelPfad): Umzug[] {
  const umzug = [{ alt, neu }];
  if (istSeitenDatei(alt) && !istHandschrift(alt)) umzug.push({ alt: unterseitenOrdner(alt), neu: unterseitenOrdner(neu) });
  return umzug;
}

const unterseitenOrdner = (seite: RelPfad): RelPfad => verbinden(elternPfad(seite), ohneEndung(seite));

/** Zurücknehmen: was am Ziel eines Verschiebens entstand, kommt an den alten Ort. */
function zurueck(g: Gruppe): Umzug[] {
  return g.eintraege.flatMap((e) => (e.umbau?.aktion === 'verschieben' ? mitUnterseiten(e.umbau.ziel, e.pfad) : []));
}

/** Ein anderes Gerät hat die Quelle verschoben: was am Ziel entstand, kommt dorthin, wo sie jetzt ist. */
function zumVerbleib(g: Gruppe, quelle: RelPfad, verbleib: RelPfad): Umzug[] {
  return g.eintraege.flatMap((e) => {
    const u = e.umbau;
    if (u?.aktion !== 'verschieben') return [];
    return mitUnterseiten(u.ziel, quelleNachVerbleib(e.pfad, quelle, verbleib));
  });
}

/**
 * Wo die Quelle eines Schritts jetzt liegt, wenn die Quelle `quelle` nach `verbleib` kam: dieselbe oder etwas darin,
 * und bei einer Seite auch ihr Ordner für Unterseiten (gleicher Name ohne Endung).
 */
function quelleNachVerbleib(pfad: RelPfad, quelle: RelPfad, verbleib: RelPfad): RelPfad {
  if (liegtIn(pfad, quelle)) return verbleib + pfad.slice(quelle.length);
  const stammQuelle = verbinden(elternPfad(quelle), ohneEndung(quelle));
  const stammVerbleib = verbinden(elternPfad(verbleib), ohneEndung(verbleib));
  if (stammQuelle !== quelle && liegtIn(pfad, stammQuelle)) return stammVerbleib + pfad.slice(stammQuelle.length);
  return pfad;
}
