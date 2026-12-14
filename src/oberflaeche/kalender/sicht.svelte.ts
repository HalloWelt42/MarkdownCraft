/**
 * Sicht auf die offene Doppelseite eines Notizkalenders: Kopf, Werkzeuge und Ebene teilen sie. Sie kennt
 * Kalender und Doppelseite (aus `kalender.umgebung`), blättert wie in einem gekauften Kalender (hochkant erst die
 * rechte Seite, dann die nächste Doppelseite), wechselt zwischen Jahr, Monat und Woche und hält die offenen Dialoge.
 */
import type { RelPfad } from '../../ablage/schnittstelle';
import { zeitraum } from '../../kalender/angaben';
import { ansichtVon, bezugstag, doppelseiteFuerAnsicht, type Ansicht } from '../../kalender/ansicht';
import { doppelseitenAufbau } from '../../kalender/aufbau';
import { heute as heuteVon, plus, type Monat, type Tag } from '../../kalender/datum';
import type { Doppelseite } from '../../kalender/seiten';
import type { Schreibflaeche } from '../schreibseite/flaeche';
import { blaettern as dateiBlaettern, doppelseiteOeffnen, kalender, kalenderOeffnen, type KalenderUmgebung } from './kalender.svelte';

/** Wo eine neu geöffnete Doppelseite hochkant ankommt: rückwärts geblättert auf der rechten Seite. */
let ankunft: 'links' | 'rechts' | null = null;

/** Hälfte, auf der die nächste Doppelseite hochkant ankommt (einmal gelesen). */
export function ankunftNehmen(): 'links' | 'rechts' {
  const a = ankunft ?? 'links';
  ankunft = null;
  return a;
}

/** Eintrag, der nach dem Wechsel auf seine Doppelseite aufgeht (aus der Suche); die neue Sicht nimmt ihn einmal. */
let eintragDanach: { id: string; tag: Tag } | null = null;

/** Hälfte der Doppelseite, auf der der Tag steht (hochkant). */
function haelfteVon(d: Doppelseite, k: KalenderUmgebung['angaben'], t: Tag): 'links' | 'rechts' {
  const a = doppelseitenAufbau(d, k, '');
  return a.rechts.felder.some((f) => f.tag === t && !f.fremd) ? 'rechts' : 'links';
}

export class KalenderSicht {
  /** Offener Eintrag: neu an einem Tag oder ein vorhandener (Kennung). */
  eintrag = $state<{ id: string | null; tag: Tag; vorlage?: { text: string; von?: string } } | null>(null);
  suche = $state(false);
  gestalten = $state(false);
  /** Offene Hälfte hochkant (die Fläche zeigt nur sie), sonst null. */
  haelfte = $state<'links' | 'rechts' | null>(null);

  constructor(
    private readonly pfad: () => RelPfad | undefined,
    private readonly flaeche: () => Schreibflaeche | null,
  ) {}

  get umgebung(): KalenderUmgebung | undefined {
    const p = this.pfad();
    return p ? kalender.umgebung(p) : undefined;
  }

  get doppelseite(): Doppelseite | undefined {
    return this.umgebung?.doppelseite;
  }

  get ansicht(): Ansicht | null {
    const d = this.doppelseite;
    return d ? ansichtVon(d) : null;
  }

  /** Tag, auf den sich die offene Doppelseite bezieht (heute, wenn er auf ihr liegt). */
  get tag(): Tag {
    const u = this.umgebung;
    if (!u) return heuteVon();
    // Die erste Woche beginnt womöglich im Vorjahr: der Bezug bleibt im Zeitraum des Kalenders.
    const { von, bis } = zeitraum(u.angaben);
    const t = bezugstag(u.doppelseite, u.angaben, heuteVon());
    return t < von ? von : t > bis ? bis : t;
  }

  /** Monate des Kalenders in ihrer Folge (Register am Rand des Buchs). */
  get monate(): Monat[] {
    const u = this.umgebung;
    if (!u) return [];
    const alle: Monat[] = [];
    for (const d of u.seiten) if (d.monat && !alle.includes(d.monat)) alle.push(d.monat);
    return alle;
  }

  /** Monat der offenen Doppelseite (Jahr und Notizen: der des Bezugstags). */
  get monat(): Monat {
    return (this.doppelseite?.monat ?? this.tag.slice(0, 7)) as Monat;
  }

  /** Liegt heute auf der offenen Doppelseite? (Lesezeichen "Heute") */
  get heuteHier(): boolean {
    const d = this.doppelseite;
    const u = this.umgebung;
    if (!d || !u) return false;
    const h = heuteVon();
    switch (d.art) {
      case 'woche': return !!d.tag && h >= d.tag && h <= plus(d.tag, 6);
      case 'tage': return !!d.tag && (h === d.tag || h === plus(d.tag, 1));
      case 'monat':
      case 'gewohnheiten': return d.monat === h.slice(0, 7);
      case 'jahr': {
        const { von, bis } = zeitraum(u.angaben);
        return h >= von && h <= bis;
      }
      case 'notizen': return false;
    }
  }

  /**
   * Monat über sein Register aufschlagen: in der Monatsansicht seine Monatsseite, sonst seine Woche (im laufenden
   * Monat die von heute); die Jahresübersicht wechselt in den Monat, wo es Monatsseiten gibt.
   */
  monatZeigen(m: Monat): void {
    const u = this.umgebung;
    if (!u) return;
    const h = heuteVon();
    const tag = h.slice(0, 7) === m ? h : (`${m}-01` as Tag);
    const gewuenscht: Ansicht = this.ansicht === 'woche' ? 'woche' : 'monat';
    const d = doppelseiteFuerAnsicht(u.seiten, gewuenscht, tag);
    if (d && gewuenscht === 'monat') return void this.oeffnen(d);
    this.tagOeffnen(tag);
  }

  /** Nächste (1) oder vorige (-1) Seite: hochkant erst die andere Hälfte der Doppelseite. */
  blaettern(richtung: 1 | -1): void {
    const f = this.flaeche();
    const p = this.pfad();
    if (!p) return;
    if (f?.haelfte === 'links' && richtung === 1) return void this.haelfteZeigen('rechts');
    if (f?.haelfte === 'rechts' && richtung === -1) return void this.haelfteZeigen('links');
    ankunft = richtung === 1 ? 'links' : 'rechts';
    void dateiBlaettern(p, richtung).then((ok) => {
      if (!ok) ankunft = null;
    });
  }

  /** Hochkant die linke oder rechte Seite der Doppelseite (die Fläche zeichnet weiter dasselbe Papier). */
  haelfteZeigen(h: 'links' | 'rechts'): void {
    this.flaeche()?.eigenesPapierHaelfte(h);
    this.haelfte = h;
  }

  /** Doppelseite öffnen (gleiche Datei: nichts zu tun). */
  oeffnen(d: Doppelseite): void {
    const u = this.umgebung;
    if (!u || u.doppelseite.schluessel === d.schluessel) return;
    void doppelseiteOeffnen(u.ordner, d);
  }

  /** Woche (oder Tagesseite) des Tags, hochkant auf seiner Hälfte; liegt er nicht im Kalender, passiert nichts. */
  tagOeffnen(t: Tag, eintrag?: string): void {
    const u = this.umgebung;
    if (!u) return;
    const d = doppelseiteFuerAnsicht(u.seiten, 'woche', t);
    if (!d) return;
    const h = haelfteVon(d, u.angaben, t);
    if (d.schluessel === u.doppelseite.schluessel) {
      if (this.flaeche()?.haelfte) this.haelfteZeigen(h);
      if (eintrag) this.eintragOeffnen(eintrag, t);
      return;
    }
    ankunft = h;
    eintragDanach = eintrag ? { id: eintrag, tag: t } : null;
    this.oeffnen(d);
  }

  /** Nach dem Wechsel: den mitgegebenen Eintrag öffnen (einmal). */
  ankunftEintrag(): void {
    if (!eintragDanach) return;
    const { id, tag } = eintragDanach;
    eintragDanach = null;
    this.eintragOeffnen(id, tag);
  }

  ansichtZeigen(a: Ansicht): void {
    const u = this.umgebung;
    if (!u) return;
    const d = doppelseiteFuerAnsicht(u.seiten, a, this.tag);
    if (d) this.oeffnen(d);
  }

  heute(): void {
    const u = this.umgebung;
    if (u) void kalenderOeffnen(u.ordner, heuteVon());
  }

  /** Neuer Eintrag am Tag `t` (ohne: am Bezugstag der Seite). */
  neuerEintrag(t?: Tag, vorlage?: { text: string; von?: string }): void {
    this.eintrag = { id: null, tag: t ?? this.tag, ...(vorlage ? { vorlage } : {}) };
  }

  eintragOeffnen(id: string, tag: Tag): void {
    this.eintrag = { id, tag };
  }
}
