/**
 * Begriffe eines Arbeitsbereichs: Verzeichnis `.klartext/begriffe.md` lesen und pflegen, Wiki-Ziele
 * auflösen, Begriffe im Text erkennen, Verwendungen zeigen und global umbenennen.
 *
 * Der Dienst kennt die Ablage nur über den offenen Bereich und die Seiten über eine schmale Quelle, die der
 * Arbeitsbereich stellt (kein Kreisimport). Seiten ändert er ausschließlich als Textersetzung der Wiki-Links;
 * der Rest jeder Datei bleibt byte-genau.
 */
import { gut, schlecht, type Arbeitsbereich, type Eintrag, type Ergebnis, type Fassung, type RelPfad } from '../../ablage/schnittstelle';
import type { Begriff, BegriffeDienst, Fundstelle, LinkZiel } from '../vertrag';
import { ersetzen, findeWikiLinks, handschriftZielNachUmzug, istHandschriftZiel, type WikiFund } from '../links';
import { satzUm } from '../suche';
import { istMarkdown, natuerlich } from '../pfade';
import { KERN_TEXTE } from '../../texte/kern';
import { wikiLinkSchreiben, wikiZielMaskieren } from '../../markdown/dialekt';
import { Aufloeser, istAdresse, seitenZielPfad, zerlegen, type Aufloesung } from './aufloesung';
import { Erkenner, type ErkennungsEintrag } from './erkennen';
import { BEGRIFFE_DATEI, BegriffeDatei, begriffSchluessel, weiterleitungAuf, WEITERLEITUNG } from './tabelle';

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

export class BegriffeKern implements BegriffeDienst {
  private datei = BegriffeDatei.lesen('');
  private dateiText = '';
  private fassung: Fassung | undefined;
  private stand = $state(0);
  private aufloeserZwischen: Aufloeser | null = null;
  private erkennerZwischen: Erkenner | null = null;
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
    this.erkennerZwischen = null;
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

  aufloesen(ziel: string): LinkZiel {
    return this.aufloesung(ziel).ziel;
  }

  /** Auflösung mit Kette und Stufe (für Verwendungen, Umbenennen und Rückverweise). */
  aufloesung(ziel: string): Aufloesung {
    void this.stand;
    return this.aufloeser().aufloesen(ziel);
  }

  verwendungen(name: string): Fundstelle[] {
    const b = this.aufloeser().begriff(name);
    if (!b) return [];
    return this.fundstellen((f) => this.aufloesung(f.ziel).kette.includes(b.name));
  }

  folgenUmbenennen(alt: string, _neu: string): Fundstelle[] {
    const b = this.aufloeser().begriff(alt);
    if (!b) return [];
    return this.fundstellen((f) => this.trifftUmbenennen(f, b));
  }

  folgenEntfernen(name: string): Fundstelle[] {
    const b = this.aufloeser().begriff(name);
    if (!b) return [];
    const ohne = this.aufloeserOhne(b);
    return this.fundstellen((f) => this.aufloesung(f.ziel).kette.includes(b.name) && ohne.aufloesen(f.ziel).ziel.art === 'fehlt');
  }

  erkennen(text: string): { start: number; ende: number; ziel: string }[] {
    return this.erkenner().erkennen(text);
  }

  erwaehnungenOhneLink(pfad: RelPfad): Fundstelle[] {
    const woerter: ErkennungsEintrag[] = [{ wort: this.q.titel(pfad), ziel: this.q.titel(pfad) }];
    for (const b of this.liste()) {
      const z = this.aufloesen(b.name);
      if (z.art !== 'seite' || z.pfad !== pfad) continue;
      for (const wort of [b.name, ...b.varianten]) woerter.push({ wort, ziel: b.name });
    }
    const erkenner = new Erkenner(woerter);
    const stellen: Fundstelle[] = [];
    for (const seite of this.linkSeiten()) {
      if (seite === pfad) continue;
      const text = this.q.text(seite);
      const treffer = erkenner.erkennen(text);
      if (treffer.length) stellen.push(this.fundstelle(seite, text, treffer[0].start, treffer[0].ende, treffer.length));
    }
    return stellen.sort((a, b) => natuerlich.compare(a.titel, b.titel));
  }

  /** Zahl der Wiki-Links, die über diesen Titel (direkt oder über den Rest eines Pfads) auf eine Seite zeigen. */
  verweiseAufTitel(titel: string): number {
    const schluessel = begriffSchluessel(titel);
    if (!schluessel || this.aufloeser().begriff(titel)) return 0;
    let anzahl = 0;
    for (const seite of this.linkSeiten()) {
      for (const f of findeWikiLinks(this.q.text(seite))) {
        const { seite: ziel } = zerlegen(f.ziel);
        const rest = ziel.slice(ziel.lastIndexOf('/') + 1);
        if (begriffSchluessel(ziel) === schluessel || begriffSchluessel(rest) === schluessel) anzahl++;
      }
    }
    return anzahl;
  }

  // ---- Ändern ----

  async anlegen(begriff: Begriff): Promise<Ergebnis<void>> {
    const b = bereinigt(begriff);
    if (!gueltigerName(b.name) || !b.ziel) return schlecht('ungueltiger_name', BEGRIFFE_DATEI);
    if (this.istName(b.name)) return schlecht('existiert_schon', BEGRIFFE_DATEI);
    if (this.bildetKreis(b.name, b.ziel)) return schlecht('ungueltiger_name', BEGRIFFE_DATEI);
    return this.dateiAendern((d) => {
      if (d.liste().some((x) => begriffSchluessel(x.name) === begriffSchluessel(b.name))) return schlecht('existiert_schon', BEGRIFFE_DATEI);
      d.anlegen(b);
      return gut(undefined);
    });
  }

  async umbenennen(alt: string, neu: string): Promise<Ergebnis<void>> {
    const b = this.begriffMitNamen(alt);
    const name = neu.trim();
    if (!b) return schlecht('nicht_gefunden', BEGRIFFE_DATEI);
    if (!gueltigerName(name)) return schlecht('ungueltiger_name', BEGRIFFE_DATEI);
    if (begriffSchluessel(name) !== begriffSchluessel(b.name) && this.istName(name)) return schlecht('existiert_schon', BEGRIFFE_DATEI);
    if (name === b.name) return gut(undefined);
    const { geschrieben, fehlgeschlagen } = await this.seitenUmschreiben(b, name);
    const r = await this.dateiAendern((d) => {
      const jetzt = d.liste().find((x) => begriffSchluessel(x.name) === begriffSchluessel(b.name));
      if (!jetzt) return schlecht('nicht_gefunden', BEGRIFFE_DATEI);
      // Seiten, die nicht umgeschrieben werden konnten, lösen über den alten Namen als Variante weiter auf.
      const varianten = fehlgeschlagen.length ? [...jetzt.varianten, jetzt.name] : jetzt.varianten;
      const umbenannt: Begriff = { ...jetzt, name, varianten };
      if (this.ueberfluessig(umbenannt)) d.entfernen(jetzt.name);
      else d.ersetzen(jetzt.name, umbenannt);
      weiterleitungenUmlenken(d, jetzt.name, name);
      return gut(undefined);
    });
    if (geschrieben.length) await this.q.geschrieben(geschrieben);
    if (!r.ok) return r;
    return fehlgeschlagen.length ? schlecht('konflikt', fehlgeschlagen[0]) : gut(undefined);
  }

  async umlenken(name: string, ziel: string): Promise<Ergebnis<void>> {
    const b = this.begriffMitNamen(name);
    const neuesZiel = ziel.trim();
    if (!b) return schlecht('nicht_gefunden', BEGRIFFE_DATEI);
    if (!neuesZiel || this.bildetKreis(b.name, neuesZiel)) return schlecht('ungueltiger_name', BEGRIFFE_DATEI);
    return this.dateiAendern((d) => (d.ersetzen(b.name, { ...b, ziel: neuesZiel }) ? gut(undefined) : schlecht('nicht_gefunden', BEGRIFFE_DATEI)));
  }

  async zusammenlegen(von: string, nach: string): Promise<Ergebnis<void>> {
    const quelle = this.begriffMitNamen(von);
    const ziel = this.begriffMitNamen(nach);
    if (!quelle || !ziel) return schlecht('nicht_gefunden', BEGRIFFE_DATEI);
    if (begriffSchluessel(quelle.name) === begriffSchluessel(ziel.name)) return schlecht('ungueltiger_name', BEGRIFFE_DATEI);
    return this.dateiAendern((d) => {
      const vorhanden = new Set([ziel.name, ...ziel.varianten].map(begriffSchluessel));
      const varianten = [...ziel.varianten];
      for (const v of [quelle.name, ...quelle.varianten]) {
        if (vorhanden.has(begriffSchluessel(v))) continue;
        vorhanden.add(begriffSchluessel(v));
        varianten.push(v);
      }
      d.ersetzen(ziel.name, { ...ziel, varianten, beschreibung: ziel.beschreibung || quelle.beschreibung });
      d.entfernen(quelle.name);
      weiterleitungenUmlenken(d, quelle.name, ziel.name);
      return gut(undefined);
    });
  }

  async entfernen(name: string): Promise<Ergebnis<void>> {
    const b = this.begriffMitNamen(name);
    if (!b) return schlecht('nicht_gefunden', BEGRIFFE_DATEI);
    return this.dateiAendern((d) => (d.entfernen(b.name) ? gut(undefined) : schlecht('nicht_gefunden', BEGRIFFE_DATEI)));
  }

  /**
   * Nach Umbenennen oder Verschieben: Ziele in der Begriffe-Datei ziehen mit, und auf Wunsch entsteht eine
   * Weiterleitung vom alten Titel auf den neuen Pfad (FORMAT.md). Seiten selbst bleiben unverändert.
   */
  async nachUmzug(umzug: (pfad: RelPfad) => RelPfad | null, weiterleitung?: { titel: string; pfad: RelPfad }): Promise<Ergebnis<void>> {
    if (!this.q.bereich()?.faehigkeiten.ordner) return gut(undefined);
    const nachher = (b: Begriff): Begriff => ({ ...b, ziel: neuesBegriffZiel(b.ziel, umzug) ?? b.ziel });
    // Eine angelegte Weiterleitung, deren Seite wieder so heißt wie sie (zurück umbenannt), hat keinen Zweck mehr.
    const ueberholt = (b: Begriff) => b.beschreibung === KERN_TEXTE.weiterleitungBeschreibung && this.ueberfluessig(nachher(b));
    const betroffen = this.liste().some((b) => neuesBegriffZiel(b.ziel, umzug) !== null || ueberholt(b));
    if (!betroffen && !weiterleitung) return gut(undefined);
    return this.dateiAendern((d) => {
      for (const b of d.liste()) {
        if (ueberholt(b)) d.entfernen(b.name);
        else if (neuesBegriffZiel(b.ziel, umzug) !== null) d.ersetzen(b.name, nachher(b));
      }
      const titel = weiterleitung?.titel.trim();
      if (weiterleitung && titel && gueltigerName(titel) && !d.liste().some((x) => begriffSchluessel(x.name) === begriffSchluessel(titel))) {
        d.anlegen({ name: titel, ziel: seitenZielPfad(weiterleitung.pfad), varianten: [], beschreibung: KERN_TEXTE.weiterleitungBeschreibung });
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

  private aufloeserOhne(b: Begriff): Aufloeser {
    return this.aufloeserMit(this.datei.liste().filter((x) => x !== b && begriffSchluessel(x.name) !== begriffSchluessel(b.name)));
  }

  private erkenner(): Erkenner {
    if (this.erkennerZwischen) return this.erkennerZwischen;
    const eintraege: ErkennungsEintrag[] = [];
    for (const b of this.datei.liste()) for (const wort of [b.name, ...b.varianten]) eintraege.push({ wort, ziel: b.name });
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
    this.erkennerZwischen = new Erkenner(eintraege);
    return this.erkennerZwischen;
  }

  private begriffMitNamen(name: string): Begriff | undefined {
    return this.datei.liste().find((b) => begriffSchluessel(b.name) === begriffSchluessel(name));
  }

  private istName(name: string): boolean {
    return this.begriffMitNamen(name) !== undefined;
  }

  /** Link, den Umbenennen von `b` umschreibt: er löst über den Namen von `b` auf (auch als Rest eines alten Pfads). */
  private trifftUmbenennen(f: WikiFund, b: Begriff): boolean {
    const a = this.aufloesung(f.ziel);
    return (a.stufe === 'name' || a.stufe === 'rest') && a.kette[0] === b.name;
  }

  /** Schreibt alle Wiki-Links auf `b` auf den neuen Namen um; sichtbarer Text bleibt, wo er vom Namen abweicht. */
  private async seitenUmschreiben(b: Begriff, neu: string): Promise<{ geschrieben: RelPfad[]; fehlgeschlagen: RelPfad[] }> {
    const geschrieben: RelPfad[] = [];
    const fehlgeschlagen: RelPfad[] = [];
    for (const seite of this.linkSeiten()) {
      if (!findeWikiLinks(this.q.text(seite)).some((f) => this.trifftUmbenennen(f, b))) continue;
      const ok = await this.q.umschreiben(seite, (text) => this.linksUmbenennen(text, b, neu));
      if (ok) geschrieben.push(seite);
      else fehlgeschlagen.push(seite);
    }
    return { geschrieben, fehlgeschlagen };
  }

  private linksUmbenennen(text: string, b: Begriff, neu: string): string {
    const ersetzungen: { start: number; ende: number; neu: string }[] = [];
    for (const f of findeWikiLinks(text)) {
      if (!this.trifftUmbenennen(f, b)) continue;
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

  /** Würde `name -> ziel` einen Kreis von Weiterleitungen bilden? */
  private bildetKreis(name: string, ziel: string): boolean {
    const besucht = new Set([begriffSchluessel(name)]);
    let weiter = weiterleitungAuf(ziel);
    while (weiter !== null) {
      const s = begriffSchluessel(zerlegen(weiter).seite);
      if (besucht.has(s)) return true;
      besucht.add(s);
      const naechster = this.aufloeser().begriff(zerlegen(weiter).seite);
      weiter = naechster ? weiterleitungAuf(naechster.ziel) : null;
    }
    return false;
  }

  private fundstellen(trifft: (f: WikiFund) => boolean): Fundstelle[] {
    const stellen: Fundstelle[] = [];
    for (const seite of this.linkSeiten()) {
      const text = this.q.text(seite);
      const treffer = findeWikiLinks(text).filter(trifft);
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
  };
}

/** Weiterleitungen `-> alt` zeigen danach auf `neu`. */
function weiterleitungenUmlenken(d: BegriffeDatei, alt: string, neu: string): void {
  for (const b of d.liste()) {
    const weiter = weiterleitungAuf(b.ziel);
    if (weiter === null) continue;
    const { seite, anker } = zerlegen(weiter);
    if (begriffSchluessel(seite) !== begriffSchluessel(alt)) continue;
    d.ersetzen(b.name, { ...b, ziel: `${WEITERLEITUNG} ${neu}${anker ? `#${anker}` : ''}` });
  }
}

/** Neues Ziel eines Begriffs nach einem Umzug, oder null, wenn er nicht betroffen ist. */
function neuesBegriffZiel(ziel: string, umzug: (pfad: RelPfad) => RelPfad | null): string | null {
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
