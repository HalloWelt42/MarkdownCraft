/**
 * Gesamtsicherung in der Oberfläche: verbindet `src/sicherung` mit der Ablage dieses Browsers, merkt die
 * letzte Sicherung und sagt der Startseite, wann sie erinnert. Nur wo es Bereiche im Speicher des Browsers gibt; in
 * der App für den Rechner liegen die Bereiche als Ordner auf dem Gerät und brauchen diese Sicherung nicht.
 */
import { version } from '../../../package.json';
import { browserBereiche } from '../../ablage/index';
import { browserDokumentAnlegen, browserDokumente } from '../../ablage/browser-ordner';
import { gut, schlecht } from '../../ablage/schnittstelle';
import { einstellungen, einstellungenAngleichen, einstellungenLesen } from '../../kern/einstellungen.svelte';
import { EINSTELLUNGEN_SCHLUESSEL } from '../../sprachen/sprachen';
import { datum, uhrzeit } from '../../sprachen/format';
import { T } from '../../texte/huelle';
import { ZipZuGross } from '../../export/zip';
import { sicherungErstellen, sicherungsDateiname, sicherungsUmfang, type SicherungsQuellen, type SicherungsStand, type SicherungsUmfang } from '../../sicherung/sichern';
import { einspielen, KeineSicherung, sicherungLesen, type EinspielZiele, type GeleseneSicherung } from '../../sicherung/einspielen';
import { einspielPlan, type PlanEintrag } from '../../sicherung/plan';
import { ZipZuGrossZumLesen } from '../../sicherung/zip-lesen';
import { ablage } from '../dienste/ablage';
import { dateiAusgeben, speichernMitDialog } from '../dienste/ausgabe';
import { speicherwahl } from '../dienste/speicherwahl.svelte';
import { dokumenteImBrowser } from '../start/im-browser.svelte';
import { melden } from '../zustand/meldungen.svelte';

/** Wo MarkdownCraft den Zeitpunkt der letzten Sicherung ablegt (gehört nicht selbst in eine Sicherung). */
const ZULETZT_SCHLUESSEL = 'markdowncraft.sicherung.zuletzt';
const TAG_MS = 24 * 60 * 60 * 1000;

/** Was von den Einstellungen dieses Browsers in eine Sicherung gehört; alles andere ist Zustand des Geräts. */
export function sicherbareEinstellung(schluessel: string): boolean {
  return (
    schluessel === EINSTELLUNGEN_SCHLUESSEL ||
    schluessel.startsWith('klartext.favoriten.') ||
    schluessel === 'markdowncraft.startbild' ||
    schluessel === 'klartext.formel-werkstatt'
  );
}

function speicherLesen(): Record<string, string> {
  const werte: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      const w = k && sicherbareEinstellung(k) ? localStorage.getItem(k) : null;
      if (k && w !== null) werte[k] = w;
    }
  } catch {
    /* kein Speicher: ohne Einstellungen sichern */
  }
  return werte;
}

/** Gibt es hier Bereiche oder Dokumente im Speicher des Browsers? Nur dann gibt es die Gesamtsicherung. */
export function sicherungMoeglich(): boolean {
  return browserBereiche(ablage) !== null;
}

/** Gibt es hier Dokumente im Speicher des Browsers (nicht in jedem Browser)? Sonst nennt die Sicherung sie nicht. */
export function dokumenteMoeglich(): boolean {
  return browserDokumente(ablage) !== null;
}

function quellen(): SicherungsQuellen {
  const bereiche = browserBereiche(ablage);
  const dokumente = browserDokumente(ablage);
  return {
    app: version,
    uhr: () => Date.now(),
    bereiche: async () => (bereiche ? (await bereiche.liste()).map((b) => ({ id: b.id, name: b.name, angelegt: b.angelegt })) : []),
    dateienVon: async (id) => (bereiche ? bereiche.dateienRoh(id) : gut([])),
    dokumente: async () => (dokumente ? (await dokumente.liste()).map((d) => ({ id: d.id, name: d.name, groesse: d.groesse })) : []),
    dokumentLesen: async (id) => (dokumente ? dokumente.lesen(id) : schlecht('nicht_gefunden')),
    einstellungen: speicherLesen,
  };
}

function zuletztLesen(): number | null {
  try {
    const wert = Number(localStorage.getItem(ZULETZT_SCHLUESSEL));
    return Number.isFinite(wert) && wert > 0 ? wert : null;
  } catch {
    return null;
  }
}

/** Tag und Uhrzeit für Anzeigen ("12.12.2026", "21:40"). */
export function zeitpunkt(ms: number): { tag: string; zeit: string } {
  return {
    tag: datum(ms, { day: '2-digit', month: '2-digit', year: 'numeric' }),
    zeit: uhrzeit(ms, { hour: '2-digit', minute: '2-digit' }),
  };
}

class SicherungZustand {
  umfang = $state.raw<SicherungsUmfang | null>(null);
  /** Stand des Packens, solange eine Sicherung entsteht. */
  packen = $state.raw<SicherungsStand | null>(null);
  /** Läuft das Lesen einer Sicherung zum Einspielen? */
  liest = $state(false);
  zuletzt = $state<number | null>(zuletztLesen());

  async umfangZaehlen(): Promise<void> {
    this.umfang = await sicherungsUmfang(quellen()).catch(() => null);
  }

  /** Schreibt die Sicherung und gibt sie aus (Herunterladen oder Speichern-Dialog). */
  async herunterladen(): Promise<void> {
    if (this.packen) return;
    this.packen = { fertig: 0, gesamt: 1 };
    try {
      const s = await sicherungErstellen(quellen(), { fortschritt: (stand) => (this.packen = stand) });
      const name = sicherungsDateiname(s.manifest.erstellt);
      await dateiAusgeben(new File([s.zip], name, { type: 'application/zip' }), T.sicherung.herunterladen);
      this.zuletzt = s.manifest.erstellt;
      try {
        localStorage.setItem(ZULETZT_SCHLUESSEL, String(this.zuletzt));
      } catch {
        /* nicht merkbar: dann erinnert die Startseite weiter */
      }
      // Mit Speichern-Dialog meldet die Ausgabe selbst, wo die Datei liegt; ein Herunterladen meldet MarkdownCraft.
      if (!speichernMitDialog()) melden(T.sicherung.gespeichert(name), 'erfolg');
      if (s.fehlend.length) melden(T.sicherung.fehlend(s.fehlend.join(', ')), 'info');
    } catch (f) {
      melden(f instanceof ZipZuGross ? T.sicherung.zuGross : T.sicherung.fehler, 'fehler');
    } finally {
      this.packen = null;
    }
  }

  /** Liest eine gewählte Sicherung; null mit Meldung, wenn sie sich nicht einspielen lässt. */
  async lesen(datei: File): Promise<GeleseneSicherung | null> {
    this.liest = true;
    try {
      const gelesen = await sicherungLesen(datei, sicherbareEinstellung, T.sicherung.inhaltLeer);
      if (!gelesen.manifest.bereiche.length && !gelesen.manifest.dokumente.length && !Object.keys(gelesen.einstellungen).length) {
        melden(T.sicherung.leer, 'info');
        return null;
      }
      return gelesen;
    } catch (f) {
      melden(
        f instanceof KeineSicherung ? T.sicherung.keineSicherung : f instanceof ZipZuGrossZumLesen ? T.sicherung.zuGrossZumLesen : T.sicherung.unlesbar,
        'fehler',
      );
      return null;
    } finally {
      this.liest = false;
    }
  }

  /** Plan für eine gelesene Sicherung gegen das, was hier liegt (auch im Papierkorb). */
  async plan(gelesen: GeleseneSicherung): Promise<PlanEintrag[]> {
    const bereiche = browserBereiche(ablage);
    const dokumente = browserDokumente(ablage);
    const vorhanden = {
      bereiche: bereiche ? [...(await bereiche.liste()), ...(await bereiche.papierkorb())].map((b) => ({ id: b.id, name: b.name })) : [],
      dokumente: dokumente ? [...(await dokumente.liste()), ...(await dokumente.papierkorb())].map((d) => ({ id: d.id, name: d.name })) : [],
    };
    const tag = datum(gelesen.manifest.erstellt, { day: '2-digit', month: '2-digit' });
    return einspielPlan(gelesen.manifest, vorhanden, T.sicherung.kopieZusatz(tag));
  }

  /** Spielt die gewählten Einträge ein und meldet das Ergebnis. */
  async einspielen(gelesen: GeleseneSicherung, gewaehlt: PlanEintrag[], mitEinstellungen: boolean): Promise<void> {
    const bereiche = browserBereiche(ablage);
    const dokumentAnlegen = browserDokumentAnlegen(ablage);
    const ziele: EinspielZiele = {
      bereichAnlegen: async (name, wunschId, dateien) => (bereiche ? bereiche.ausSicherungAnlegen(name, wunschId, dateien) : schlecht('unbekannt')),
      dokumentAnlegen: async (name, daten, wunschId) => (dokumentAnlegen ? dokumentAnlegen(name, daten, wunschId ?? undefined) : schlecht('unbekannt')),
      einstellungenSetzen: (werte) => {
        // Woher die Zeichnungsanwendung kommt, bleibt wie hier eingestellt: Eine fremde Sicherung soll keine fremde
        // Seite einbinden, die dann jede Zeichnung bekommt.
        const roh = werte[EINSTELLUNGEN_SCHLUESSEL];
        if (roh !== undefined) werte = { ...werte, [EINSTELLUNGEN_SCHLUESSEL]: JSON.stringify({ ...einstellungenLesen(roh), zeichnungQuelle: einstellungen.zeichnungQuelle }) };
        for (const [k, w] of Object.entries(werte)) {
          try {
            localStorage.setItem(k, w);
          } catch {
            /* nicht speicherbar */
          }
        }
        const neu = werte[EINSTELLUNGEN_SCHLUESSEL];
        if (neu !== undefined) einstellungenAngleichen(einstellungenLesen(neu));
      },
    };
    const r = await einspielen(gelesen, gewaehlt, mitEinstellungen, ziele);
    const anzahl = r.angelegt.length + (r.einstellungen ? 1 : 0);
    if (anzahl) melden(T.sicherung.eingespielt(anzahl), 'erfolg');
    if (r.gescheitert.length) melden(T.sicherung.gescheitert(r.gescheitert.join(', ')), 'fehler');
    if (gelesen.abgelehnt.length) melden(T.sicherung.draussen(gelesen.abgelehnt.length), 'info');
    await Promise.all([speicherwahl.laden(), dokumenteImBrowser.laden()]);
    void this.umfangZaehlen();
  }

  /**
   * Erinnerung der Startseite: Tage seit der letzten Sicherung, -1 für "noch nie", null für keine Erinnerung (aus, nichts
   * zu sichern oder noch nicht fällig).
   */
  async faellig(jetzt = Date.now()): Promise<number | null> {
    const tage = einstellungen.sicherungErinnernTage;
    if (!tage || !sicherungMoeglich()) return null;
    if (this.zuletzt !== null && jetzt - this.zuletzt < tage * TAG_MS) return null;
    const q = quellen();
    const [bereiche, dokumente] = await Promise.all([q.bereiche(), q.dokumente()]);
    if (!bereiche.length && !dokumente.length) return null;
    return this.zuletzt === null ? -1 : Math.floor((jetzt - this.zuletzt) / TAG_MS);
  }
}

export const sicherung = new SicherungZustand();

