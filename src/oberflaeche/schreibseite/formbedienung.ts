/**
 * Formen auf der Schreibfläche: eine Form wählen, ihre Griffe zeigen und Züge an ihr führen (aufziehen,
 * nach dem Halten nachführen, Größe, Drehen, Enden, Verschieben), dazu das Menü der Form (Farbe, Stärke, Füllung,
 * Duplizieren, Löschen). Jede Änderung ist ein Befehl der Fläche (ein Schritt für Rückgängig); die Form behält ihre
 * Kennung und bekommt vom Befehl einen neuen Stand, ein Duplikat ist eine neue Form. Die Wahl folgt ihr.
 *
 * Die Fläche (`flaeche.ts`) entscheidet, welcher Zeiger was tut, und reicht Orte in Blattpixeln herein. Griffe stehen
 * in der Hilfsebene des Blatts und sind auf dem Schirm bei jedem Zoom gleich groß; sie fangen `griffPx` weit.
 */
import { aufSeiteGehalten, formKopien } from '../../handschrift/auswahl';
import { aufziehen, griffAn, griffe, nachfuehren, sichtbar, verschoben, ziehen, type GriffArt } from '../../handschrift/formen/bearbeiten';
import { formInnen, formRahmen, formTrifft } from '../../handschrift/formen/geometrie';
import { formGeaendert, formGleich, formNeu, istOffen, type Form, type FormArt, type FormUmriss, type Ort } from '../../handschrift/formen/modell';
import { rahmenTreffen, type Blatt, type Rahmen } from '../../handschrift/modell';
import { befehlBuendel, befehlFormenEntfernen, befehlFormenErsetzen, befehlFormenHinzu, type Befehl } from '../../handschrift/verlauf';
import { massAusweichen, massNachbarnAusweichen, massRahmen, type MassUmgebung } from '../../handschrift/formen/mass';
import { endeAnlegen, istVerbunden, loesen, mitziehen } from '../../handschrift/formen/verbindung';
import { VORGABEN } from '../../handschrift/vorgaben';

const F = VORGABEN.formen;
const NS = 'http://www.w3.org/2000/svg';

/** Was die Fläche der Bedienung der Formen gibt. */
export interface FormGastgeber {
  readonly blatt: Blatt;
  readonly zoom: number;
  /** Offene Seite in Blattpixeln: Formen entstehen nur auf ihr und bleiben beim Ziehen auf ihr. */
  readonly seite: Rahmen;
  /** Befehl ausführen; `neu` sind die Formen, die er anlegt (bleiben im Vordergrund, bis ihre Kacheln stehen). */
  ausfuehren(befehl: Befehl, neu: readonly Form[]): void;
  /** Form unter dem Stift im Vordergrund, und welche Formen solange fehlen. */
  vorschau(f: Form | null, verborgen: ReadonlySet<string>): void;
  /** Rahmen in Blattpixeln zu Pixeln der Fläche. */
  aufSchirm(r: Rahmen): Rahmen;
  /** Liegt eine Form in dem, was gerade offen ist (auf einer Buchseite: Seite oder Zettel)? */
  zuSehen(f: Form): boolean;
  /** Die Form mit der Zugehörigkeit, die ihr Ort ergibt (Buchseite: auf dem Zettel oder auf der Seite). */
  zugeordnet<F extends Form>(f: F): F;
  /** Neue Form aus einem Umriss mit Farbe und Stärke (und Füllung) der Wahl. */
  neueForm(umriss: FormUmriss, vorbild?: { farbe: string; staerke: number }): Form;
  /** Gewählte Form geändert: Rahmen auf dem Schirm (für ihr Menü, mit Platz für den Drehgriff) oder null. */
  gemeldet(wahl: { form: Form; rahmen: Rahmen; verbunden: boolean } | null): void;
  /** Eine Form ist entstanden (Hinweis mit ihrem Namen). */
  entstanden(f: Form): void;
}

type Zug =
  | { art: 'aufziehen'; formArt: FormArt; start: Ort; form: Form | null }
  | { art: 'gehalten'; basis: Form; p0: Ort; form: Form }
  | { art: 'griff'; griff: GriffArt; start: Ort; basis: Form; form: Form };

export class FormBedienung {
  private wahlId: string | null = null;
  private zug: Zug | null = null;
  private readonly griffeEl: SVGGElement;

  constructor(private readonly gast: FormGastgeber, hilfe: SVGSVGElement) {
    this.griffeEl = document.createElementNS(NS, 'g');
    this.griffeEl.setAttribute('class', 'sf-griffe');
    hilfe.append(this.griffeEl);
  }

  /** Fangweite in Blattpixeln, auf dem Schirm bei jedem Zoom gleich. */
  private fang(): number {
    return F.griffPx / this.gast.zoom;
  }

  get gewaehlt(): Form | null {
    return this.wahlId === null ? null : (this.gast.blatt.formen.find((f) => f.id === this.wahlId) ?? null);
  }

  get zugLaeuft(): boolean {
    return this.zug !== null;
  }

  /**
   * Liegt die Form auf der offenen Seite? Neben ihr liegt der Tisch: Eine Form, die die Seite nicht berührt, entsteht
   * dort nicht (wie ein Strich ganz auf dem Tisch).
   */
  private aufDemBlatt(f: Form): boolean {
    return this.gast.zuSehen(f) && rahmenTreffen(formRahmen(f), this.gast.seite);
  }

  /** Punkt waagrecht auf die offene Seite geholt: Aufziehen und Griffe enden am Rand der Seite. */
  private waagrechtAufSeite(p: Ort): Ort {
    const s = this.gast.seite;
    return { x: Math.min(s.x1, Math.max(s.x0, p.x)), y: p.y };
  }

  /**
   * Eine Form, die rechts oder links über die Seite ragt (aus einem gehaltenen Strich, gedreht), rückt waagrecht ganz
   * auf sie, so weit sie passt (Entscheidung des Nutzers vom 12.12.2026, "Am Rand enden"): Neben der Seite wäre sie
   * nicht zu sehen, und beim nächsten Öffnen würde das Blatt sonst breiter (`breiteBeimLesen`).
   */
  private amRandGehalten(f: Form): Form {
    const dx = aufSeiteGehalten(formRahmen(f), 0, 0, this.gast.seite, true).dx;
    return Math.abs(dx) < 0.01 ? f : verschoben(f, dx, 0);
  }

  /**
   * Oberste Form unter dem Punkt (Antippen), nur auf der offenen Seite: Auf dem Tisch daneben (auch über der nächsten
   * Seite, die der Beschnitt verbirgt) wird keine Form gewählt.
   */
  an(p: Ort): Form | null {
    const s = this.gast.seite;
    if (p.x < s.x0 || p.x > s.x1 || p.y < s.y0 || p.y > s.y1) return null;
    const formen = this.gast.blatt.formen;
    for (let i = formen.length - 1; i >= 0; i--) if (this.aufDemBlatt(formen[i]) && formTrifft(formen[i], p, this.fang())) return formen[i];
    return null;
  }

  waehlen(id: string): void {
    this.wahlId = id;
    this.zeigen();
  }

  abwaehlen(): void {
    if (this.wahlId === null && !this.griffeEl.childElementCount) return;
    this.wahlId = null;
    this.zeigen();
  }

  /** Nach einem Befehl von außen (Rückgängig, neues Blatt): Gibt es die gewählte Form nicht mehr, ist die Wahl weg. */
  pruefen(): void {
    if (this.wahlId !== null && !this.gewaehlt) this.wahlId = null;
    this.zeigen();
  }

  // ---------- Züge ----------

  /** Zug an der gewählten Form, wenn p auf einem ihrer Griffe oder in ihr liegt. */
  zugAmGewaehlten(p: Ort): boolean {
    const f = this.gewaehlt;
    if (!f) return false;
    const griff = griffAn(f, p, this.gast.zoom, this.fang(), formInnen);
    if (!griff) return false;
    this.zug = { art: 'griff', griff, start: p, basis: f, form: f };
    this.gast.vorschau(f, new Set([f.id]));
    this.gast.gemeldet(null);
    return true;
  }

  /** Antippen und gleich ziehen: die Form unter p wählen und verschieben. */
  waehlenUndZiehen(p: Ort): boolean {
    const f = this.an(p);
    if (!f) return false;
    this.waehlen(f.id);
    this.zug = { art: 'griff', griff: 'schieben', start: p, basis: f, form: f };
    this.gast.vorschau(f, new Set([f.id]));
    this.gast.gemeldet(null);
    return true;
  }

  aufziehenBeginn(formArt: FormArt, p: Ort): void {
    this.abwaehlen();
    this.zug = { art: 'aufziehen', formArt, start: p, form: null };
  }

  /** Nach dem Halten: aus dem Strich ist `form` geworden; der Stift liegt noch bei p0 und führt nach. */
  gehaltenBeginn(form: Form, p0: Ort): void {
    this.abwaehlen();
    this.zug = { art: 'gehalten', basis: form, p0, form };
    this.gast.vorschau(form, new Set());
  }

  zugWeiter(p: Ort): void {
    const z = this.zug;
    if (!z) return;
    if (z.art === 'aufziehen') {
      // Wie gezogen muss sie die Seite berühren (ganz auf dem Tisch entsteht keine), dann endet sie an ihrem Rand.
      const gezogen = this.gast.neueForm(aufziehen(z.formArt, z.start, p));
      const umriss = aufziehen(z.formArt, this.waagrechtAufSeite(z.start), this.waagrechtAufSeite(p));
      z.form = this.aufDemBlatt(this.gast.zugeordnet(gezogen)) && sichtbar(umriss) ? this.amRandGehalten(this.gast.neueForm(umriss)) : null;
      this.gast.vorschau(z.form, new Set());
      return;
    }
    if (z.art === 'gehalten') {
      z.form = this.amRandGehalten(nachfuehren(z.basis, z.p0, p));
      this.gast.vorschau(z.form, new Set());
      return;
    }
    // Ein Griff am Rand endet an der Kante der Seite; gedreht rückt die Form waagrecht auf sie, wenn sie hinausragt.
    const ziel = z.griff === 'drehen' ? p : this.waagrechtAufSeite(p);
    let neu = z.griff === 'schieben' ? z.basis : this.amRandGehalten(ziehen(z.basis, z.griff, z.start, ziel));
    // Ein gezogenes Ende rastet am Ende einer anderen Linie ein und hängt dann an ihr.
    if ((z.griff === 'a' || z.griff === 'b') && istOffen(neu)) neu = endeAnlegen(neu, z.griff, this.gast.blatt.formen, this.fang());
    if (z.griff === 'schieben') {
      // Verschoben bleibt die Form ganz auf der offenen Seite.
      const d = aufSeiteGehalten(formRahmen(z.basis), p.x - z.start.x, p.y - z.start.y, this.gast.seite);
      neu = verschoben(z.basis, d.dx, d.dy);
    }
    z.form = neu;
    this.gast.vorschau(neu, new Set([z.basis.id]));
    this.griffeZeichnen(neu);
  }

  /** Zug zu Ende: übernehmen (ein Befehl) oder verwerfen. */
  zugEnde(uebernehmen = true): void {
    const z = this.zug;
    this.zug = null;
    if (!z) {
      this.gast.vorschau(null, new Set());
      return;
    }
    // Erst übernehmen, dann die Vorschau weg: Die neue Form steht so ohne Lücke da (kein Aufblitzen der alten).
    if (z.art === 'griff') {
      if (uebernehmen && !formGleich(z.form, z.basis)) {
        const neu = this.gast.zugeordnet(this.massGewichen(formGeaendert(z.form)));
        // Hängen andere Linien an einem bewegten Ende, ziehen ihre Enden mit, im selben Schritt.
        const mit = mitziehen(z.basis, neu, this.gast.blatt.formen);
        const nachbarn = massNachbarnAusweichen([neu, ...mit.map(([, g]) => g)], this.umgebung(neu.id)).filter(([a]) => !mit.some(([b]) => b.id === a.id));
        this.gast.ausfuehren(befehlFormenErsetzen([[z.basis, neu], ...mit, ...nachbarn]), [neu]);
        this.wahlId = neu.id;
      }
      this.gast.vorschau(null, new Set());
      this.zeigen();
      return;
    }
    const f = z.form;
    if (!uebernehmen || !f || !sichtbar(f) || !this.aufDemBlatt(this.gast.zugeordnet(f))) {
      this.gast.vorschau(null, new Set());
      return;
    }
    const neu = this.gast.zugeordnet(formNeu(f));
    this.gast.ausfuehren(this.hinzuMitAusweichen(neu), [neu]);
    this.gast.vorschau(null, new Set());
    this.wahlId = neu.id;
    this.zeigen();
    this.gast.entstanden(neu);
  }

  /** Was auf dem Blatt liegt, ohne die Form `ohne` (für das Ausweichen der Längenangaben). */
  private umgebung(ohne: string): MassUmgebung {
    return { formen: this.gast.blatt.formen.filter((f) => f.id !== ohne), striche: this.gast.blatt.striche };
  }

  /** Eine Linie mit Längenangabe nach einer Änderung: Die Angabe weicht aus, wenn sie jetzt etwas überdeckt. */
  private massGewichen(f: Form): Form {
    return istOffen(f) && f.mass ? massAusweichen(f, this.umgebung(f.id)) : f;
  }

  /** Eine neue Form hinzufügen; Längenangaben, die sie überdeckt, weichen im selben Schritt aus. */
  private hinzuMitAusweichen(f: Form): Befehl {
    const hinzu = befehlFormenHinzu([f]);
    const nachbarn = massNachbarnAusweichen([f], this.umgebung(f.id));
    return nachbarn.length ? befehlBuendel([hinzu, befehlFormenErsetzen(nachbarn)]) : hinzu;
  }

  /** Eine fertige Form ablegen und wählen (Werkzeug Formen, Automatisch); ganz auf dem Tisch neben der Seite entsteht keine. */
  ablegen(form: Form, waehlen = true): void {
    const f = this.gast.zugeordnet(this.amRandGehalten(form));
    if (!this.aufDemBlatt(this.gast.zugeordnet(form))) return;
    this.gast.ausfuehren(this.hinzuMitAusweichen(f), [f]);
    // Eine Linie am Lineal (Profil Mathematik) bleibt ungewählt: Man zeichnet einfach weiter wie mit dem Stift.
    if (!waehlen) return;
    this.wahlId = f.id;
    this.zeigen();
    this.gast.entstanden(f);
  }

  // ---------- Menü der Form ----------

  /** Farbe, Stärke oder Füllung (nur geschlossene Formen) der gewählten Form ändern. */
  setzen(aenderung: { farbe?: string; staerke?: number; fuellung?: boolean }): void {
    const alt = this.gewaehlt;
    if (!alt) return;
    const werte = {
      ...(aenderung.farbe !== undefined ? { farbe: aenderung.farbe } : {}),
      ...(aenderung.staerke !== undefined ? { staerke: aenderung.staerke } : {}),
    };
    const neu = istOffen(alt) ? formGeaendert(alt, werte) : formGeaendert(alt, { ...werte, ...(aenderung.fuellung !== undefined ? { fuellung: aenderung.fuellung } : {}) });
    if (formGleich(alt, neu)) return;
    this.gast.ausfuehren(befehlFormenErsetzen([[alt, neu]]), [neu]);
    this.wahlId = neu.id;
    this.zeigen();
  }

  /** Versetzte Kopie; sie bleibt auf der offenen Seite (wie Duplizieren mit dem Lasso). */
  duplizieren(): void {
    const f = this.gewaehlt;
    if (!f) return;
    const d = aufSeiteGehalten(formRahmen(f), F.versatz, F.versatz, this.gast.seite);
    const kopie = this.gast.zugeordnet(formKopien([f], d.dx, d.dy)[0]);
    this.gast.ausfuehren(befehlFormenHinzu([kopie]), [kopie]);
    this.wahlId = kopie.id;
    this.zeigen();
  }

  /** Alle Verbindungen der gewählten Linie lösen, ihre eigenen und die anderer Linien zu ihr. */
  verbindungLoesen(): void {
    const f = this.gewaehlt;
    if (!f) return;
    const paare = loesen(f, this.gast.blatt.formen);
    if (!paare.length) return;
    const neu = paare.find(([a]) => a.id === f.id)?.[1] ?? f;
    this.gast.ausfuehren(befehlFormenErsetzen(paare), []);
    this.wahlId = neu.id;
    this.zeigen();
  }

  loeschen(): void {
    const f = this.gewaehlt;
    if (!f) return;
    this.wahlId = null;
    this.gast.ausfuehren(befehlFormenEntfernen([f.id]), []);
    this.zeigen();
  }

  // ---------- Anzeige ----------

  /** Griffe neu zeichnen und das Menü an die Form melden (nach Zoom, Rollen und jeder Änderung). */
  zeigen(): void {
    this.griffeZeichnen(this.zug?.art === 'griff' ? this.zug.form : null);
    this.melden();
  }

  /** Nur das Menü an die neue Lage (Rollen, Zoomen). */
  melden(): void {
    const f = this.zug ? null : this.gewaehlt;
    if (!f) {
      this.gast.gemeldet(null);
      return;
    }
    // Die Längenangabe einer Linie gehört dazu, samt ihrem Griff: Das Menü verdeckt sie nicht.
    const r = this.gast.aufSchirm(istOffen(f) && f.mass ? massRahmen(f, formRahmen(f)) : formRahmen(f));
    // Über dem Rahmen steht der Drehgriff: Das Menü hält Abstand zu ihm.
    const oben = istOffen(f) ? (f.mass ? F.griffRadiusPx : 0) : F.drehAbstandPx + F.griffRadiusPx;
    this.gast.gemeldet({ form: f, rahmen: { ...r, y0: r.y0 - oben }, verbunden: istVerbunden(f, this.gast.blatt.formen) });
  }

  /** Rahmen, Eckgriffe und Drehgriff (oder Endgriffe) der gewählten Form; `vorschau` beim Ziehen. */
  private griffeZeichnen(vorschau: Form | null = null): void {
    const f = vorschau ?? this.gewaehlt;
    if (!f) {
      this.griffeEl.innerHTML = '';
      return;
    }
    const z = this.gast.zoom;
    const r = F.griffRadiusPx / z;
    const teile: string[] = [];
    const zahl = (w: number) => w.toFixed(2);
    if (!istOffen(f)) {
      const ecken = griffe(f, z).filter((g) => g.id.startsWith('ecke'));
      teile.push(`<path class="sf-formrahmen" d="M${ecken.map((g) => `${zahl(g.p.x)} ${zahl(g.p.y)}`).join('L')}Z"/>`);
    }
    for (const g of griffe(f, z)) {
      if (g.von) teile.push(`<path class="sf-formrahmen" d="M${zahl(g.von.x)} ${zahl(g.von.y)}L${zahl(g.p.x)} ${zahl(g.p.y)}"/>`);
      // Ein verbundenes Ende ist ein gefüllter Griff.
      const verbunden = (g.id === 'a' || g.id === 'b') && istVerbunden(f, this.gast.blatt.formen, g.id);
      teile.push(`<circle class="sf-griff${g.id === 'drehen' ? ' sf-drehgriff' : ''}${verbunden ? ' sf-verbunden' : ''}" data-griff="${g.id}" cx="${zahl(g.p.x)}" cy="${zahl(g.p.y)}" r="${zahl(r)}"/>`);
    }
    this.griffeEl.innerHTML = teile.join('');
  }
}
