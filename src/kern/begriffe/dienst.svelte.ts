/**
 * Begriffe eines Arbeitsbereichs: Verzeichnis `.klartext/begriffe.md` lesen und pflegen, Wiki-Ziele
 * auflösen, Begriffe im Text erkennen, Verwendungen zeigen und global umbenennen. Ein Begriff gilt im ganzen Bereich
 * oder in einer Mappe; jeder Link löst darum von der Seite aus auf, auf der er steht.
 *
 * Der Dienst kennt die Ablage nur über den offenen Bereich und die Seiten über eine schmale Quelle, die der
 * Arbeitsbereich stellt (kein Kreisimport). Seiten ändert er ausschließlich als Textersetzung der Wiki-Links;
 * der Rest jeder Datei bleibt byte-genau.
 */
import { gut, schlecht, type Arbeitsbereich, type Eintrag, type Ergebnis, type Fassung, type RelPfad } from '../../ablage/schnittstelle';
import type { Begriff, BegriffeDienst, BegriffKennung, Fundstelle, LinkZiel, ZielWechsel } from '../vertrag';

export type { ZielWechsel } from '../vertrag';
import { ersetzen, findeWikiLinks, handschriftZielNachUmzug, istHandschriftZiel, type WikiFund } from '../links';
import { satzUm } from '../suche';
import { dokumentArt, elternPfad, istMarkdown, natuerlich } from '../pfade';
import { KERN_TEXTE } from '../../texte/kern';
import { wikiLinkSchreiben, wikiZielMaskieren } from '../../markdown/dialekt';
import { Aufloeser, istAdresse, mappenKette, mappenKetteAb, seitenZielPfad, zerlegen, type Aufloesung } from './aufloesung';
import { Erkenner, type ErkennungsEintrag } from './erkennen';
import { BEGRIFFE_DATEI, BegriffeDatei, begriffSchluessel, gleicherBegriff, mappeNormal, mappeSchluessel, weiterleitungAuf, WEITERLEITUNG } from './tabelle';

/** Was der Dienst vom Arbeitsbereich braucht. */
export interface BegriffeQuelle {
  bereich(): Arbeitsbereich | null;
  /** Alle Einträge des Bereichs (Dateien und Ordner). */
  eintraege(): readonly Eintrag[];
  /** Seiten mit gelesenem Text. */
  seiten(): readonly RelPfad[];
  titel(pfad: RelPfad): string;
  text(pfad: RelPfad): string;
  /** Datei frisch lesen, umschreiben und mit Fassungsprüfung schreiben; liefert, ob geschrieben wurde. */
  umschreiben(pfad: RelPfad, umschreiben: (text: string) => string): Promise<boolean>;
  /** Nach eigenem Schreiben: Baum und Suche nachziehen, Ereignis an Dokument und Hülle. */
  geschrieben(pfade: RelPfad[]): Promise<void>;
}

/** Zeichen, die in einem Namen Wiki-Links brechen würden. */
const UNGUELTIG_IM_NAMEN = /[[\]|#\n\r]/;


type Umzug = (pfad: RelPfad) => RelPfad | null;

export class BegriffeKern implements BegriffeDienst {
  private datei = BegriffeDatei.lesen('');
  private dateiText = '';
  private fassung: Fassung | undefined;
  private stand = $state(0);
  private aufloeserZwischen: Aufloeser | null = null;
  /** Erkenner je Mappenkette (Schlüssel: die Kette), denn welche Begriffe gelten, hängt von der Seite ab. */
  private readonly erkennerZwischen = new Map<string, Erkenner>();
  private signatur = '';
  /** Zählt jedes Setzen des Textes (gegen veraltetes Lesen in `laden`). */
  private gesetzt = 0;
  private readonly beobachter = new Set<() => void>();

  constructor(private readonly q: BegriffeQuelle) {}

  // ---- Laden und Reaktion ----

  /** Liest die Datei neu, wenn sie sich geändert hat (nach jedem Laden des Bereichs, auch bei Änderungen von außen). */
  async laden(): Promise<void> {
    const bereich = this.q.bereich();
    if (!bereich?.faehigkeiten.ordner) return this.textSetzen('', undefined);
    // Hat eigenes Schreiben den Text inzwischen gesetzt, ist das Gelesene älter und wird verworfen.
    const vorher = this.gesetzt;
    const aktuell = () => bereich === this.q.bereich() && vorher === this.gesetzt;
    const info = await bereich.info(BEGRIFFE_DATEI);
    if (!aktuell()) return;
    if (!info.ok) return this.textSetzen('', undefined);
    if (this.fassung && info.wert.fassung && gleich(this.fassung, info.wert.fassung)) return this.quelleGeaendert();
    const r = await bereich.leseText(BEGRIFFE_DATEI);
    if (!aktuell()) return;
    this.textSetzen(r.ok ? r.wert.text : '', r.ok ? r.wert.fassung : undefined);
  }

  /** Das Dokument hat die Begriffe-Datei selbst gespeichert (Seite "Begriffe" im Editor). */
  textUebernehmen(text: string, fassung: Fassung): void {
    this.textSetzen(text, fassung);
  }

  leeren(): void {
    this.textSetzen('', undefined);
  }

  /** Seiten oder Titel haben sich geändert: Auflösung neu bilden, Beobachter benachrichtigen, wenn sich etwas ändert. */
  quelleGeaendert(): void {
    this.aufloeserZwischen = null;
    this.erkennerZwischen.clear();
    const signatur = `${this.dateiText}\u0000${this.q
      .seiten()
      .map((p) => `${p}\u0001${this.q.titel(p)}`)
      .join('\u0002')}`;
    if (signatur === this.signatur) return;
    this.signatur = signatur;
    this.stand++;
    for (const r of [...this.beobachter]) r();
  }

  beiAenderung(rueckruf: () => void): () => void {
    this.beobachter.add(rueckruf);
    return () => this.beobachter.delete(rueckruf);
  }

  // ---- Abfragen ----

  liste(): Begriff[] {
    void this.stand;
    return this.datei.liste();
  }

  aufloesen(ziel: string, von?: RelPfad): LinkZiel {
    return this.aufloesung(ziel, von).ziel;
  }

  /** Auflösung mit Kette und Stufe (für Verwendungen, Umbenennen und Rückverweise); `von` wie bei `aufloesen`. */
  aufloesung(ziel: string, von?: RelPfad): Aufloesung {
    void this.stand;
    return this.aufloeser().aufloesen(ziel, mappenKette(von));
  }

  begriffZiel(k: BegriffKennung): LinkZiel {
    void this.stand;
    const b = this.begriffMit(k);
    if (!b) return { art: 'fehlt', ziel: k.name };
    return this.aufloeser().aufloesen(b.name, mappenKetteAb(b.mappe)).ziel;
  }

  mappen(): string[] {
    void this.stand;
    const mappen = new Set<string>();
    for (const pfad of this.q.seiten()) {
      if (!istMarkdown(pfad) && dokumentArt(pfad) !== 'text') continue;
      for (let m = elternPfad(pfad); m; m = elternPfad(m)) {
        if (m.split('/').some((teil) => teil.startsWith('.'))) break;
        mappen.add(m);
      }
    }
    return [...mappen].sort((a, b) => natuerlich.compare(a, b));
  }

  mappeVon(pfad: RelPfad): string {
    const vorhanden = new Set(this.mappen().map(mappeSchluessel));
    return mappenKette(pfad).find((m) => m && vorhanden.has(mappeSchluessel(m))) ?? '';
  }

  verwendungen(k: BegriffKennung): Fundstelle[] {
    const b = this.begriffMit(k);
    if (!b) return [];
    return this.fundstellen((f, seite) => this.aufloesung(f.ziel, seite).kette.some((x) => gleicherBegriff(x, b)));
  }

  folgenUmbenennen(k: BegriffKennung, _neu: string): Fundstelle[] {
    const b = this.begriffMit(k);
    if (!b) return [];
    return this.fundstellen((f, seite) => this.trifftUmbenennen(f, seite, b));
  }

  folgenEntfernen(k: BegriffKennung): Fundstelle[] {
    const b = this.begriffMit(k);
    if (!b) return [];
    const ohne = this.aufloeserMit(this.datei.liste().filter((x) => !gleicherBegriff(x, b)));
    return this.fundstellen((f, seite) =>
      this.aufloesung(f.ziel, seite).kette.some((x) => gleicherBegriff(x, b)) && ohne.aufloesen(f.ziel, mappenKette(seite)).ziel.art === 'fehlt');
  }

  folgenMappeAendern(k: BegriffKennung, mappe: string): Fundstelle[] {
    const b = this.begriffMit(k);
    if (!b || mappeSchluessel(mappe) === mappeSchluessel(b.mappe)) return [];
    const nachher = this.aufloeserMit(this.datei.liste().map((x) => (gleicherBegriff(x, b) ? { ...x, mappe: mappeNormal(mappe) } : x)));
    return this.fundstellen((f, seite) => !gleichesZiel(this.aufloesen(f.ziel, seite), nachher.aufloesen(f.ziel, mappenKette(seite)).ziel));
  }

  erkennen(text: string, von?: RelPfad): { start: number; ende: number; ziel: string }[] {
    return this.erkenner(mappenKette(von)).erkennen(text);
  }

  erwaehnungenOhneLink(pfad: RelPfad): Fundstelle[] {
    const titel = this.q.titel(pfad);
    // Begriffe, die auf diese Seite zeigen; ob einer auf einer anderen Seite gilt, hängt von deren Mappen ab.
    const kandidaten = this.liste().filter((b) => {
      const z = this.begriffZiel(b);
      return z.art === 'seite' && z.pfad === pfad;
    });
    const stellen: Fundstelle[] = [];
    for (const seite of this.linkSeiten()) {
      if (seite === pfad) continue;
      const kette = mappenKette(seite);
      const woerter: ErkennungsEintrag[] = [{ wort: titel, ziel: titel }];
      for (const b of kandidaten) {
        const gilt = this.aufloeser().begriff(b.name, kette);
        if (gilt && gleicherBegriff(gilt, b)) for (const wort of [b.name, ...b.varianten]) woerter.push({ wort, ziel: b.name });
      }
      const text = this.q.text(seite);
      const treffer = new Erkenner(woerter).erkennen(text);
      if (treffer.length) stellen.push(this.fundstelle(seite, text, treffer[0].start, treffer[0].ende, treffer.length));
    }
    return stellen.sort((a, b) => natuerlich.compare(a.titel, b.titel));
  }

  /** Zahl der Wiki-Links, die über diesen Titel (direkt oder über den Rest eines Pfads) auf eine Seite zeigen. */
  verweiseAufTitel(titel: string): number {
    const schluessel = begriffSchluessel(titel);
    if (!schluessel) return 0;
    let anzahl = 0;
    for (const seite of this.linkSeiten()) {
      // Gilt auf dieser Seite ein Begriff mit dem Namen des Titels, geht der Link über ihn, nicht über den Titel.
      if (this.aufloeser().begriff(titel, mappenKette(seite))) continue;
      for (const f of findeWikiLinks(this.q.text(seite))) {
        const { seite: ziel } = zerlegen(f.ziel);
        const rest = ziel.slice(ziel.lastIndexOf('/') + 1);
        if (begriffSchluessel(ziel) === schluessel || begriffSchluessel(rest) === schluessel) anzahl++;
      }
    }
    return anzahl;
  }

  /**
   * Links auf Seiten, die ein Umzug bewegt, und die danach über die Begriffe ein anderes Ziel finden:
   * andere Mappen gelten, oder Begriffe ziehen mit ihrer Mappe um. Links, die ohne Begriff auflösen, zählen nicht.
   */
  umzugsWechsel(umzug: Umzug): ZielWechsel[] {
    const nachher = this.aufloeserNachUmzug(umzug);
    const wechsel: ZielWechsel[] = [];
    for (const alt of this.linkSeiten()) {
      const neu = umzug(alt);
      if (neu === null) continue;
      const kette = mappenKette(alt);
      const ketteNeu = mappenKette(neu);
      const je = new Map<string, ZielWechsel>();
      for (const f of findeWikiLinks(this.q.text(alt))) {
        if (!zerlegen(f.ziel).seite) continue;
        const v = this.aufloeser().aufloesen(f.ziel, kette);
        const n = nachher.aufloesen(f.ziel, ketteNeu);
        if (!v.kette.length && !n.kette.length) continue;
        const vorher = zielNachUmzug(v.ziel, umzug);
        if (gleichesZiel(vorher, n.ziel)) continue;
        const da = je.get(f.ziel);
        if (da) da.anzahl++;
        else je.set(f.ziel, { pfad: alt, titel: this.q.titel(alt), ziel: f.ziel, anzahl: 1, vorher, nachher: n.ziel });
      }
      wechsel.push(...je.values());
    }
    return wechsel;
  }

  /**
   * Nach dem Umzug: Links aus `wechsel` behalten ihr bisheriges Ziel, als Pfad geschrieben (`[[Astrax/Wirtschaft#
   * Materie|Materie]]`, der sichtbare Text bleibt). Ein Ziel, das ins Leere zeigte, bleibt unverändert. Liefert die
   * geschriebenen Seiten; melden muss sie der Aufrufer, und zwar erst nach dem Umzug, damit offene Seiten unter ihrem
   * neuen Pfad nachladen.
   */
  async zieleFesthalten(wechsel: readonly ZielWechsel[], umzug: Umzug): Promise<RelPfad[]> {
    const geschrieben: RelPfad[] = [];
    const seiten = new Map<RelPfad, Map<string, string>>();
    for (const w of wechsel) {
      const fest = festesZiel(w.vorher, zerlegen(w.ziel).anker);
      if (fest === null) continue;
      const neu = umzug(w.pfad) ?? w.pfad;
      const ziele = seiten.get(neu) ?? new Map<string, string>();
      ziele.set(w.ziel, fest);
      seiten.set(neu, ziele);
    }
    for (const [pfad, ziele] of seiten) {
      const umschreiben = (text: string) => {
        const ersetzungen: { start: number; ende: number; neu: string }[] = [];
        for (const f of findeWikiLinks(text)) {
          const fest = ziele.get(f.ziel);
          if (fest === undefined) continue;
          if (f.mitText) ersetzungen.push({ start: f.start, ende: f.ende, neu: wikiZielMaskieren(fest) });
          else ersetzungen.push({ start: f.von, ende: f.bis, neu: wikiLinkSchreiben(fest, f.text, f.inTabelle) });
        }
        return ersetzen(text, ersetzungen);
      };
      if (await this.q.umschreiben(pfad, umschreiben)) geschrieben.push(pfad);
    }
    return geschrieben;
  }

  // ---- Ändern ----

  async anlegen(begriff: Begriff): Promise<Ergebnis<void>> {
    const b = bereinigt(begriff);
    if (!gueltigerName(b.name) || !b.ziel) return schlecht('ungueltiger_name', BEGRIFFE_DATEI);
    if (this.begriffMit(b)) return schlecht('existiert_schon', BEGRIFFE_DATEI);
    if (this.bildetKreis(b, b.ziel)) return schlecht('ungueltiger_name', BEGRIFFE_DATEI);
    return this.dateiAendern((d) => {
      if (d.liste().some((x) => gleicherBegriff(x, b))) return schlecht('existiert_schon', BEGRIFFE_DATEI);
      d.anlegen(b);
      return gut(undefined);
    });
  }

  async umbenennen(k: BegriffKennung, neu: string): Promise<Ergebnis<void>> {
    const b = this.begriffMit(k);
    const name = neu.trim();
    if (!b) return schlecht('nicht_gefunden', BEGRIFFE_DATEI);
    if (!gueltigerName(name)) return schlecht('ungueltiger_name', BEGRIFFE_DATEI);
    if (begriffSchluessel(name) !== begriffSchluessel(b.name) && this.begriffMit({ name, mappe: b.mappe })) return schlecht('existiert_schon', BEGRIFFE_DATEI);
    if (name === b.name) return gut(undefined);
    const { geschrieben, fehlgeschlagen } = await this.seitenUmschreiben(b, name);
    const r = await this.dateiAendern((d) => {
      const jetzt = d.liste().find((x) => gleicherBegriff(x, b));
      if (!jetzt) return schlecht('nicht_gefunden', BEGRIFFE_DATEI);
      // Seiten, die nicht umgeschrieben werden konnten, lösen über den alten Namen als Variante weiter auf.
      const varianten = fehlgeschlagen.length ? [...jetzt.varianten, jetzt.name] : jetzt.varianten;
      const umbenannt: Begriff = { ...jetzt, name, varianten };
      weiterleitungenUmlenken(d, jetzt, name);
      if (this.ueberfluessig(umbenannt)) d.entfernen(jetzt);
      else d.ersetzen(jetzt, umbenannt);
      return gut(undefined);
    });
    if (geschrieben.length) await this.q.geschrieben(geschrieben);
    if (!r.ok) return r;
    return fehlgeschlagen.length ? schlecht('konflikt', fehlgeschlagen[0]) : gut(undefined);
  }

  async umlenken(k: BegriffKennung, ziel: string): Promise<Ergebnis<void>> {
    const b = this.begriffMit(k);
    const neuesZiel = ziel.trim();
    if (!b) return schlecht('nicht_gefunden', BEGRIFFE_DATEI);
    if (!neuesZiel || this.bildetKreis(b, neuesZiel)) return schlecht('ungueltiger_name', BEGRIFFE_DATEI);
    return this.dateiAendern((d) => (d.ersetzen(b, { ...b, ziel: neuesZiel }) ? gut(undefined) : schlecht('nicht_gefunden', BEGRIFFE_DATEI)));
  }

  async zusammenlegen(von: BegriffKennung, nach: BegriffKennung): Promise<Ergebnis<void>> {
    const quelle = this.begriffMit(von);
    const ziel = this.begriffMit(nach);
    if (!quelle || !ziel) return schlecht('nicht_gefunden', BEGRIFFE_DATEI);
    if (gleicherBegriff(quelle, ziel)) return schlecht('ungueltiger_name', BEGRIFFE_DATEI);
    // Die Seiten der Quelle müssen das Ziel finden: dieselbe Mappe, eine Mappe darum oder der ganze Bereich.
    if (!mappenKetteAb(quelle.mappe).some((m) => mappeSchluessel(m) === mappeSchluessel(ziel.mappe))) return schlecht('ungueltiger_name', BEGRIFFE_DATEI);
    return this.dateiAendern((d) => {
      const vorhanden = new Set([ziel.name, ...ziel.varianten].map(begriffSchluessel));
      const varianten = [...ziel.varianten];
      for (const v of [quelle.name, ...quelle.varianten]) {
        if (vorhanden.has(begriffSchluessel(v))) continue;
        vorhanden.add(begriffSchluessel(v));
        varianten.push(v);
      }
      weiterleitungenUmlenken(d, quelle, ziel.name);
      d.ersetzen(ziel, { ...ziel, varianten, beschreibung: ziel.beschreibung || quelle.beschreibung });
      d.entfernen(quelle);
      return gut(undefined);
    });
  }

  async entfernen(k: BegriffKennung): Promise<Ergebnis<void>> {
    const b = this.begriffMit(k);
    if (!b) return schlecht('nicht_gefunden', BEGRIFFE_DATEI);
    return this.dateiAendern((d) => (d.entfernen(b) ? gut(undefined) : schlecht('nicht_gefunden', BEGRIFFE_DATEI)));
  }

  async mappeAendern(k: BegriffKennung, mappe: string): Promise<Ergebnis<void>> {
    const b = this.begriffMit(k);
    const neu = mappeNormal(mappe);
    if (!b) return schlecht('nicht_gefunden', BEGRIFFE_DATEI);
    if (mappeSchluessel(neu) === mappeSchluessel(b.mappe)) return gut(undefined);
    if (this.begriffMit({ name: b.name, mappe: neu })) return schlecht('existiert_schon', BEGRIFFE_DATEI);
    return this.dateiAendern((d) => (d.ersetzen(b, { ...b, mappe: neu }) ? gut(undefined) : schlecht('nicht_gefunden', BEGRIFFE_DATEI)));
  }

  /**
   * Nach Umbenennen oder Verschieben: Ziele in der Begriffe-Datei ziehen mit, und auf Wunsch entsteht eine
   * Weiterleitung vom alten Titel auf den neuen Pfad (FORMAT.md). Seiten selbst bleiben unverändert.
   */
  async nachUmzug(umzug: (pfad: RelPfad) => RelPfad | null, weiterleitung?: { titel: string; pfad: RelPfad }): Promise<Ergebnis<void>> {
    if (!this.q.bereich()?.faehigkeiten.ordner) return gut(undefined);
    const nachher = (b: Begriff): Begriff => begriffNachUmzug(b, umzug);
    const geaendert = (b: Begriff) => neuesBegriffZiel(b.ziel, umzug) !== null || neueMappe(b.mappe, umzug) !== null;
    // Eine angelegte Weiterleitung, deren Seite wieder so heißt wie sie (zurück umbenannt), hat keinen Zweck mehr.
    const ueberholt = (b: Begriff) => b.beschreibung === KERN_TEXTE.weiterleitungBeschreibung && this.ueberfluessig(nachher(b));
    const betroffen = this.liste().some((b) => geaendert(b) || ueberholt(b));
    if (!betroffen && !weiterleitung) return gut(undefined);
    return this.dateiAendern((d) => {
      for (const b of d.liste()) {
        if (ueberholt(b)) d.entfernen(b);
        else if (geaendert(b)) d.ersetzen(b, nachher(b));
      }
      const titel = weiterleitung?.titel.trim();
      // Die Weiterleitung vom alten Titel gilt im ganzen Bereich, wie der Titel selbst.
      if (weiterleitung && titel && gueltigerName(titel) && !d.liste().some((x) => gleicherBegriff(x, { name: titel, mappe: '' }))) {
        d.anlegen({ name: titel, ziel: seitenZielPfad(weiterleitung.pfad), varianten: [], beschreibung: KERN_TEXTE.weiterleitungBeschreibung, mappe: '' });
      }
      return gut(undefined);
    });
  }

  // ---- Innenleben ----

  private textSetzen(text: string, fassung: Fassung | undefined): void {
    this.gesetzt++;
    this.fassung = fassung;
    if (text !== this.dateiText) {
      this.dateiText = text;
      this.datei = BegriffeDatei.lesen(text);
    }
    this.quelleGeaendert();
  }

  private aufloeser(): Aufloeser {
    if (this.aufloeserZwischen) return this.aufloeserZwischen;
    this.aufloeserZwischen = this.aufloeserMit(this.datei.liste());
    return this.aufloeserZwischen;
  }

  /** Seiten, in denen Links stehen können (Markdown); wörtlicher Text wird nie nach Links durchsucht oder umgeschrieben. */
  private linkSeiten(): RelPfad[] {
    return this.q.seiten().filter((pfad) => istMarkdown(pfad));
  }

  private aufloeserMit(begriffe: readonly Begriff[]): Aufloeser {
    const seiten = this.q.seiten().map((pfad) => ({ pfad, titel: this.q.titel(pfad) }));
    const eintraege = this.q.eintraege().map((e) => ({ pfad: e.pfad, art: e.art }));
    return new Aufloeser({ begriffe, seiten, eintraege });
  }

  /** Auflösung, wie sie nach einem Umzug gilt: Seiten, Einträge, Ziele und Mappen der Begriffe mit neuen Pfaden. */
  private aufloeserNachUmzug(umzug: Umzug): Aufloeser {
    const seiten = this.q.seiten().map((pfad) => ({ pfad: umzug(pfad) ?? pfad, titel: this.q.titel(pfad) }));
    const eintraege = this.q.eintraege().map((e) => ({ pfad: umzug(e.pfad) ?? e.pfad, art: e.art }));
    return new Aufloeser({ begriffe: this.datei.liste().map((b) => begriffNachUmzug(b, umzug)), seiten, eintraege });
  }

  /** Erkenner für die Mappen `kette`: Begriffe der innersten Mappe zuerst, dann eindeutige Seitentitel. */
  private erkenner(kette: readonly string[]): Erkenner {
    const schluessel = kette.map(mappeSchluessel).join('\u0000');
    const vorhanden = this.erkennerZwischen.get(schluessel);
    if (vorhanden) return vorhanden;
    const eintraege: ErkennungsEintrag[] = [];
    const liste = this.datei.liste();
    for (const m of kette) {
      for (const b of liste) {
        if (mappeSchluessel(b.mappe) !== mappeSchluessel(m)) continue;
        for (const wort of [b.name, ...b.varianten]) eintraege.push({ wort, ziel: b.name });
      }
    }
    const titel = new Map<string, { titel: string; pfade: RelPfad[] }>();
    for (const pfad of this.q.seiten()) {
      const t = this.q.titel(pfad);
      const s = begriffSchluessel(t);
      const eintrag = titel.get(s);
      if (eintrag) eintrag.pfade.push(pfad);
      else titel.set(s, { titel: t, pfade: [pfad] });
    }
    // Nur eindeutige Titel: ein Vorschlag soll genau eine Seite meinen.
    for (const { titel: t, pfade } of titel.values()) if (pfade.length === 1) eintraege.push({ wort: t, ziel: t });
    const erkenner = new Erkenner(eintraege);
    this.erkennerZwischen.set(schluessel, erkenner);
    return erkenner;
  }

  private begriffMit(k: BegriffKennung): Begriff | undefined {
    return this.datei.liste().find((b) => gleicherBegriff(b, k));
  }

  /** Link, den Umbenennen von `b` umschreibt: er löst über den Namen von `b` auf (auch als Rest eines alten Pfads). */
  private trifftUmbenennen(f: WikiFund, seite: RelPfad, b: Begriff): boolean {
    const a = this.aufloesung(f.ziel, seite);
    return (a.stufe === 'name' || a.stufe === 'rest') && !!a.kette[0] && gleicherBegriff(a.kette[0], b);
  }

  /** Schreibt alle Wiki-Links auf `b` auf den neuen Namen um; sichtbarer Text bleibt, wo er vom Namen abweicht. */
  private async seitenUmschreiben(b: Begriff, neu: string): Promise<{ geschrieben: RelPfad[]; fehlgeschlagen: RelPfad[] }> {
    const geschrieben: RelPfad[] = [];
    const fehlgeschlagen: RelPfad[] = [];
    for (const seite of this.linkSeiten()) {
      if (!findeWikiLinks(this.q.text(seite)).some((f) => this.trifftUmbenennen(f, seite, b))) continue;
      const ok = await this.q.umschreiben(seite, (text) => this.linksUmbenennen(text, seite, b, neu));
      if (ok) geschrieben.push(seite);
      else fehlgeschlagen.push(seite);
    }
    return { geschrieben, fehlgeschlagen };
  }

  private linksUmbenennen(text: string, pfad: RelPfad, b: Begriff, neu: string): string {
    const ersetzungen: { start: number; ende: number; neu: string }[] = [];
    for (const f of findeWikiLinks(text)) {
      if (!this.trifftUmbenennen(f, pfad, b)) continue;
      const { seite, anker } = zerlegen(f.ziel);
      const neuesZiel = anker === undefined ? neu : `${neu}#${anker}`;
      if (f.mitText || seite === b.name) ersetzungen.push({ start: f.start, ende: f.ende, neu: wikiZielMaskieren(neuesZiel) });
      else ersetzungen.push({ start: f.von, ende: f.bis, neu: wikiLinkSchreiben(neuesZiel, f.text, f.inTabelle) });
    }
    return ersetzen(text, ersetzungen);
  }

  /** Weiterleitung, die nach Umbenennen nur noch den Titel ihrer Zielseite wiederholt. */
  private ueberfluessig(b: Begriff): boolean {
    if (b.varianten.length || (b.beschreibung && b.beschreibung !== KERN_TEXTE.weiterleitungBeschreibung)) return false;
    if (weiterleitungAuf(b.ziel) !== null) return false;
    const ziel = this.aufloeserMit([]).aufloesen(b.ziel);
    return ziel.ziel.art === 'seite' && begriffSchluessel(this.q.titel(ziel.ziel.pfad)) === begriffSchluessel(b.name) && !zerlegen(b.ziel).anker;
  }

  /**
   * Würde `b -> ziel` einen Kreis von Weiterleitungen bilden? Jede Weiterleitung sucht von der Mappe ihres Begriffs
   * aus; `b` selbst gilt dabei, wo seine Mappe in der Kette liegt.
   */
  private bildetKreis(b: BegriffKennung, ziel: string): boolean {
    const kennung = (x: BegriffKennung) => `${mappeSchluessel(x.mappe)}\u0000${begriffSchluessel(x.name)}`;
    const besucht = new Set([kennung(b)]);
    let mappe = b.mappe;
    let weiter = weiterleitungAuf(ziel);
    while (weiter !== null) {
      const name = zerlegen(weiter).seite;
      const kette = mappenKetteAb(mappe);
      const vorhanden = this.aufloeser().begriff(name, kette);
      const ebeneB = kette.findIndex((m) => mappeSchluessel(m) === mappeSchluessel(b.mappe));
      const ebeneV = vorhanden ? kette.findIndex((m) => mappeSchluessel(m) === mappeSchluessel(vorhanden.mappe)) : -1;
      // `b` gewinnt, wo er so heißt und seine Mappe näher liegt als die des gefundenen Begriffs.
      const istB = begriffSchluessel(name) === begriffSchluessel(b.name) && ebeneB >= 0 && (ebeneV < 0 || ebeneB <= ebeneV);
      const naechster: BegriffKennung | undefined = istB ? b : vorhanden;
      if (!naechster) return false;
      if (besucht.has(kennung(naechster))) return true;
      besucht.add(kennung(naechster));
      if (istB) return false;
      mappe = naechster.mappe;
      weiter = vorhanden ? weiterleitungAuf(vorhanden.ziel) : null;
    }
    return false;
  }

  private fundstellen(trifft: (f: WikiFund, seite: RelPfad) => boolean): Fundstelle[] {
    const stellen: Fundstelle[] = [];
    for (const seite of this.linkSeiten()) {
      const text = this.q.text(seite);
      const treffer = findeWikiLinks(text).filter((f) => trifft(f, seite));
      if (treffer.length) stellen.push(this.fundstelle(seite, text, treffer[0].von, treffer[0].bis, treffer.length));
    }
    return stellen.sort((a, b) => natuerlich.compare(a.titel, b.titel));
  }

  private fundstelle(pfad: RelPfad, text: string, von: number, bis: number, anzahl: number): Fundstelle {
    return { pfad, titel: this.q.titel(pfad), ausschnitt: satzUm(text, von, bis), anzahl };
  }

  /** Ändert die Datei frisch gelesen und mit Fassungsprüfung; bei einer Änderung dazwischen ein zweiter Versuch. */
  private async dateiAendern(aendern: (d: BegriffeDatei) => Ergebnis<void>): Promise<Ergebnis<void>> {
    const bereich = this.q.bereich();
    if (!bereich) return schlecht('nicht_gefunden', BEGRIFFE_DATEI);
    if (!bereich.faehigkeiten.ordner || !bereich.faehigkeiten.schreiben) return schlecht('keine_berechtigung', BEGRIFFE_DATEI);
    let letzter: Ergebnis<void> = schlecht('konflikt', BEGRIFFE_DATEI);
    for (let versuch = 0; versuch < 2; versuch++) {
      const gelesen = await bereich.leseText(BEGRIFFE_DATEI);
      if (!gelesen.ok && gelesen.fehler.art !== 'nicht_gefunden') return gelesen;
      const alt = gelesen.ok ? gelesen.wert.text : '';
      const d = BegriffeDatei.lesen(alt);
      const r = aendern(d);
      if (!r.ok) return r;
      const neu = d.text();
      if (neu === alt) {
        this.textSetzen(alt, gelesen.ok ? gelesen.wert.fassung : undefined);
        return gut(undefined);
      }
      const w = await bereich.schreibeText(BEGRIFFE_DATEI, neu, gelesen.ok ? { erwartet: gelesen.wert.fassung, basisText: alt } : { neu: true });
      if (w.ok) {
        this.textSetzen(w.wert.text ?? neu, w.wert);
        await this.q.geschrieben([BEGRIFFE_DATEI]);
        return gut(undefined);
      }
      letzter = w;
      if (w.fehler.art !== 'konflikt' && w.fehler.art !== 'existiert_schon') return w;
    }
    return letzter;
  }
}

// ---- Freie Hilfen ----

function gleich(a: Fassung, b: Fassung): boolean {
  return a.geaendert === b.geaendert && a.groesse === b.groesse;
}

function gueltigerName(name: string): boolean {
  return name.trim() !== '' && !UNGUELTIG_IM_NAMEN.test(name);
}

function bereinigt(b: Begriff): Begriff {
  return {
    name: b.name.trim(),
    ziel: b.ziel.trim(),
    varianten: b.varianten.map((v) => v.trim()).filter((v) => v !== '' && !UNGUELTIG_IM_NAMEN.test(v)),
    beschreibung: b.beschreibung.trim(),
    mappe: mappeNormal(b.mappe),
  };
}

/**
 * Weiterleitungen, die auf `alt` treffen, zeigen danach auf `neu`. Eine Weiterleitung trifft `alt`, wenn ihr Name von
 * der Mappe ihres Begriffs aus `alt` findet; gleichnamige Begriffe anderer Mappen bleiben unberührt.
 */
function weiterleitungenUmlenken(d: BegriffeDatei, alt: BegriffKennung, neu: string): void {
  const vorher = new Aufloeser({ begriffe: d.liste(), seiten: [], eintraege: [] });
  for (const b of d.liste()) {
    const weiter = weiterleitungAuf(b.ziel);
    if (weiter === null) continue;
    const { seite, anker } = zerlegen(weiter);
    const trifft = vorher.begriff(seite, mappenKetteAb(b.mappe));
    if (!trifft || !gleicherBegriff(trifft, alt)) continue;
    d.ersetzen(b, { ...b, ziel: `${WEITERLEITUNG} ${neu}${anker ? `#${anker}` : ''}` });
  }
}

/** Ein Begriff nach einem Umzug: Ziel und Mappe mit neuen Pfaden. */
function begriffNachUmzug(b: Begriff, umzug: Umzug): Begriff {
  return { ...b, ziel: neuesBegriffZiel(b.ziel, umzug) ?? b.ziel, mappe: neueMappe(b.mappe, umzug) ?? b.mappe };
}

/** Neue Mappe eines Begriffs, wenn ihr Ordner umzieht, sonst null. */
export function neueMappe(mappe: string, umzug: Umzug): string | null {
  if (!mappe) return null;
  const neu = umzug(mappe);
  return neu === null || neu === mappe ? null : neu;
}

/** Ein aufgelöstes Ziel mit den Pfaden nach einem Umzug. */
function zielNachUmzug(z: LinkZiel, umzug: Umzug): LinkZiel {
  if (z.art === 'seite' || z.art === 'handschrift') return { ...z, pfad: umzug(z.pfad) ?? z.pfad };
  return z;
}

/** Führen zwei Auflösungen an dieselbe Stelle? */
function gleichesZiel(a: LinkZiel, b: LinkZiel): boolean {
  if (a.art !== b.art) return false;
  if (a.art === 'seite' && b.art === 'seite') return a.pfad === b.pfad && (a.anker ?? '') === (b.anker ?? '');
  if (a.art === 'handschrift' && b.art === 'handschrift') return a.pfad === b.pfad && a.seite === b.seite;
  if (a.art === 'extern' && b.art === 'extern') return a.adresse === b.adresse;
  return a.art === 'fehlt' && b.art === 'fehlt';
}

/** Ziel, das einen Link auf sein bisheriges Ziel festhält, oder null (Handschrift und Leere bleiben, wie sie sind). */
export function festesZiel(z: LinkZiel, anker: string | undefined): string | null {
  if (z.art === 'extern') return z.adresse;
  if (z.art !== 'seite' || !z.pfad) return null;
  const a = anker ?? z.anker;
  return a ? `${seitenZielPfad(z.pfad)}#${a}` : seitenZielPfad(z.pfad);
}

/** Neues Ziel eines Begriffs nach einem Umzug, oder null, wenn er nicht betroffen ist. */
export function neuesBegriffZiel(ziel: string, umzug: (pfad: RelPfad) => RelPfad | null): string | null {
  // Ein Begriff auf Handschrift nennt einen Pfad im Ordner Handschrift/ und zieht mit wie ein Wiki-Link.
  if (istHandschriftZiel(ziel)) return handschriftZielNachUmzug(ziel, umzug);
  if (weiterleitungAuf(ziel) !== null || istAdresse(ziel)) return null;
  const { seite, anker } = zerlegen(ziel);
  if (!seite) return null;
  for (const kandidat of [`${seite}.md`, `${seite}.markdown`, `${seite}.txt`, seite]) {
    const neu = umzug(kandidat);
    if (neu === null) continue;
    const pfad = kandidat === seite ? neu : seitenZielPfad(neu);
    return anker === undefined ? pfad : `${pfad}#${anker}`;
  }
  return null;
}
