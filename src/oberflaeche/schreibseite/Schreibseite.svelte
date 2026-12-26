<!--
  Schreibseite einer Handschrift-Notiz: oben die eine Kopfleiste (`SchreibLeiste.svelte`) mit dem
  Schalter oben links, Weg zurück, Titel, Werkzeugen (Füller, Bleistift, Marker, Radierer, Lasso, Formen) und ihren
  Eigenschaften, Rückgängig, Wiederholen, Papier und Mehr; darunter die offene Seite des Blatts. Der Seitenkopf der
  App entfällt hier. Eine Auswahl des Lassos trägt ein Menü über sich (Farbe, Stärke, Kopieren, Ausschneiden,
  Duplizieren, Löschen), eine gewählte Form ihr eigenes (`FormMenue.svelte`). Nur der Stift zeichnet, Finger
  rollen und zoomen und wählen Formen (Stift-Kern in `handschrift/eingabe/gesten.ts`).
  Am Telefon gilt die Lesefassung ohne Werkzeuge (`geraet.ts`). Gespeichert wird über das offene Dokument wie bei
  Textseiten: Jeder Befehl meldet eine Änderung, der Text ist das Blatt als `.handschrift.svg`. Ein Strich unter dem
  Stift wird vor dem Verlassen der Seite übernommen; baut die Seite ab, während das Dokument offen bleibt (Begriffe),
  wird ihr Stand festgehalten. Die Hand löst auf Leiste und Seitenleiste keine Taste aus.
  Blättern: Ein Blatt ist in Seiten geteilt. Unten steht die Leiste zum Blättern (`BlaetterLeiste.svelte`),
  ein Finger wischt waagrecht, wo die Seite nicht weiter rollt, und `Bild ab` / `Bild auf` blättern; alle drei gehen
  denselben Weg (`blaettern`) nach der Regel in `handschrift/blaettern.ts`: erst durch die Seiten des Blatts, im Stapel
  danach zum nächsten oder vorigen Blatt (dort auf seiner letzten Seite), im Heft von Heftseite zu Heftseite. Auf der
  letzten Seite fügt "+" eine Seite an, dem Blatt oder dem Heft. Die Ansicht hält unten Platz für die Leiste.
  Buchseite: Ein Blatt mit der Angabe `buch` zeigt eine Seite aus BücherFreunde. Erst steht die ganze Seite mit
  ihren Kacheln da (`BuchEbene.svelte`), geschrieben wird in einer offenen Kachel; die Fußleiste (`BuchFuss.svelte`) führt
  von Kachel zu Kachel. Am Telefon steht nur die Seite mit ihren Eintragungen da.
-->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { handAufTastenAbweisen } from '../../handschrift/eingabe/zeiger';
  import { blattLesen, blattSchreiben } from '../../handschrift/format/svg';
  import { farbenFuer, formStaerkeStufe, staerkeStufe } from '../../handschrift/auswahl';
  import type { Form } from '../../handschrift/formen/modell';
  import type { Rahmen } from '../../handschrift/modell';
  import { VORGABEN } from '../../handschrift/vorgaben';
  import { leistenBild, schritt, type Lage } from '../../handschrift/blaettern';
  import { seiteAnfuegbar } from '../../handschrift/seiten';
  import BlaetterLeiste from './BlaetterLeiste.svelte';
  import { seiteAusZiel, seitenzielNehmen } from './seitenziel';
  import { seiteAusAnker } from '../../handschrift/heft';
  import { zwischenablage } from '../../handschrift/zwischenablage';
  import { dokumente } from '../../kern/dokument.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { ereignisse } from '../../kern/ereignisse';
  import { T } from '../../texte/huelle';
  import { aenderungMelden, reinTextAnmelden } from '../dienste/text';
  import { vorVerlassenAnmelden } from '../dienste/verlassen';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { Dokumentbindung } from './dokumentbindung';
  import { Schreibflaeche } from './flaeche';
  import Zeichenhilfe from './Zeichenhilfe.svelte';
  import { zeichenhilfe } from './hilfeZustand.svelte';
  import FormMenue from './FormMenue.svelte';
  import { hatMaus, istTelefon } from './geraet';
  import { menueLage as lageAm } from './menuelage';
  import SchreibLeiste from './SchreibLeiste.svelte';
  import BuchEbene from './BuchEbene.svelte';
  import BuchFuss from './BuchFuss.svelte';
  import { BuchSicht } from './buchsicht.svelte';
  import { schreibzustand } from './zustand.svelte';
  import { benutzt, flaechenStift, vomBlattNehmen, werteVon } from './stiftbedienung';
  import { wahlVon } from '../../handschrift/stiftwahl';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import * as handschrift from '../handschrift/dienst';
  import * as heftAktion from '../handschrift/heft';
  import { hefte } from '../handschrift/hefte.svelte';
  import { meldungenAusweichen, RAHMEN_UNTEN } from '../bausteine/schicht.svelte';
  import { jahrName } from '../../kalender/angaben';
  import { bildDaten } from '../../kalender/ansicht';
  import { doppelseitenAufbau } from '../../kalender/aufbau';
  import { doppelseitenSvg, TELEFON_SCHRIFT } from '../../kalender/bild';
  import { kalender, kalenderSchritteAnmelden } from '../kalender/kalender.svelte';
  import { DIENSTE_ANGEBOTEN, kalenderWorte, terminAusSchrift } from '../kalender/handlungen';
  import { ankunftNehmen, KalenderSicht } from '../kalender/sicht.svelte';
  import KalenderKopf from '../kalender/KalenderKopf.svelte';
  import KalenderWerkzeuge from '../kalender/KalenderWerkzeuge.svelte';
  import KalenderEbene from '../kalender/KalenderEbene.svelte';
  import KalenderRand from '../kalender/KalenderRand.svelte';
  import { anzeige } from '../zustand/anzeige.svelte';
  import type { Rahmen as PapierRahmen } from '../../handschrift/modell';
  import EintragDialog from '../kalender/EintragDialog.svelte';
  import { dialogOeffnen } from '../zustand/dialoge.svelte';

  const lesen = istTelefon();
  const maus = hatMaus();
  const wahl = einstellungen.schreibseite;
  /** Pfad dieses Blatts (folgt Umbenennen und Verschieben) und sein Stapel, falls es in einem liegt. */
  const pfad = $derived(dokumente.zustand.aktuell?.pfad);
  const umgebung = $derived(pfad ? handschrift.stapelUmgebung(pfad) : undefined);
  /** Seite eines Hefts: das Heft, seine Seiten in ihrer Reihenfolge und die Stelle dieser Seite. */
  const heftU = $derived(pfad && !umgebung ? hefte.umgebung(pfad) : undefined);
  /** Doppelseite eines Notizkalenders: eigenes Papier, eigene Werkzeuge, Blättern wie im Buch. */
  const kalU = $derived(pfad ? kalender.umgebung(pfad) : undefined);
  const umbaubar = $derived(!lesen && !!arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben);

  let flaecheEl: HTMLDivElement;
  let flaeche = $state.raw<Schreibflaeche | null>(null);
  const sicht = new KalenderSicht(() => pfad, () => flaeche);
  const buchSicht = new BuchSicht(() => flaeche);
  const istBuch = $derived(!!buchSicht.buch);
  const kalWorte = kalenderWorte();
  const kalAufbau = $derived(kalU ? doppelseitenAufbau(kalU.doppelseite, kalU.angaben, jahrName(kalU.angaben)) : null);
  const kalSchreiben = $derived(!lesen && !!arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben);

  /** Wo die Seite steht: Seite im Blatt und Stelle im Stapel oder Heft. */
  const lage = $derived.by((): Lage => {
    void schreibzustand.stand;
    const reihe = umgebung
      ? { art: 'stapel' as const, index: umgebung.index, anzahl: umgebung.stapel.blaetter.length }
      : heftU ? { art: 'heft' as const, index: heftU.index, anzahl: heftU.seiten.length } : null;
    return { seite: flaeche?.seite ?? 0, seiten: flaeche?.seiten ?? 1, reihe };
  });
  /** Was die Leiste zeigt; "+" nur, wo umgebaut werden darf. */
  const bild = $derived.by(() => {
    void schreibzustand.stand;
    const b = flaeche?.blatt;
    return leistenBild(lage, { blatt: umbaubar && !!b && seiteAnfuegbar(b), heft: umbaubar && !!heftU });
  });
  const leiste = $derived(bild.sichtbar && !istBuch && !schreibzustand.unlesbar);
  let hinweis = $state('');
  let hinweisSichtbar = $state(false);
  let hinweisUhr: ReturnType<typeof setTimeout> | undefined;

  const kannZurueck = $derived.by(() => {
    void schreibzustand.stand;
    return !!flaeche?.kannRueckgaengig;
  });
  const kannVor = $derived.by(() => {
    void schreibzustand.stand;
    return !!flaeche?.kannWiederholen;
  });

  /** Durchmesser der Punkte für die Stärken im Menü der Auswahl (Pixel), Fein, Mittel, Breit. */
  const PUNKTE = [5, 8, 12];

  /** Farbe, Stärke, Federwinkel und Druckgefühl des gewählten Stifts (`stiftbedienung.ts`; Formen nehmen die des Füllers). */
  const stiftWahl = $derived(flaechenStift(wahl));

  function farbName(id: string): string {
    return T.schreibseite.farben[id] ?? T.schreibseite.markerFarben[id] ?? id;
  }

  // ---------- Auswahl des Lassos ----------

  /** Rahmen der Auswahl in Pixeln der Fläche, null ohne Auswahl (oder solange sie gezogen wird). */
  let auswahl = $state<Rahmen | null>(null);
  let menueGroesse = $state({ breite: 0, hoehe: 0 });
  let ortGroesse = $state({ breite: 0, hoehe: 0 });
  const gewaehlt = $derived.by(() => {
    void schreibzustand.stand;
    return auswahl ? (flaeche?.gewaehlt ?? []) : [];
  });
  const gewaehlteFormen = $derived.by(() => {
    void schreibzustand.stand;
    return auswahl ? (flaeche?.gewaehlteFormen ?? []) : [];
  });
  /** Palette der Auswahl: nur Marker gewählt, dann ihre Farben, sonst die der Tinte (Formen tragen sie auch). */
  const nurMarker = $derived(gewaehlt.length > 0 && !gewaehlteFormen.length && gewaehlt.every((s) => s.werkzeug === 'marker'));
  const auswahlFarben = $derived(nurMarker ? farbenFuer('marker') : farbenFuer('fueller'));
  const auswahlStufe = $derived.by(() => {
    const stufen = new Set([...gewaehlt.map(staerkeStufe), ...gewaehlteFormen.map(formStaerkeStufe)]);
    return stufen.size === 1 ? [...stufen][0] : -1;
  });
  const auswahlFarbe = $derived.by(() => {
    const farben = new Set([...gewaehlt, ...gewaehlteFormen].filter((s) => auswahlFarben.some((f) => f.id === s.farbe)).map((s) => s.farbe));
    return farben.size === 1 ? [...farben][0] : '';
  });
  /** Gewählte Form und ihr Rahmen in Pixeln der Fläche, für ihr Menü. */
  let formWahl = $state<{ form: Form; rahmen: Rahmen; verbunden: boolean } | null>(null);
  const ablageVoll = $derived.by(() => {
    void schreibzustand.stand;
    return !zwischenablage.leer;
  });
  /** Eingeklappt: der schwebende Schalter der Leiste in Pixeln der Fläche (Menüs rücken von ihm weg), sonst null. */
  let schalter = $state<Rahmen | null>(null);
  let ortEl = $state<HTMLDivElement | null>(null);
  const frei = $derived.by(() => {
    const o = ortEl;
    if (!schalter || !o) return null;
    return { x0: schalter.x0 - o.offsetLeft, y0: schalter.y0 - o.offsetTop, x1: schalter.x1 - o.offsetLeft, y1: schalter.y1 - o.offsetTop };
  });
  /** Menü über der Auswahl, sonst darunter; nie über den Rand der Fläche, nie unter dem Schalter. */
  /** Unten in der Fläche liegende Meldungen (px); die Menüs bleiben darüber (`meldungenAusweichen`). */
  let meldungenUnten = $state(0);
  /** Der Teil der Fläche, in dem die Menüs stehen dürfen. */
  const menueOrt = $derived({ breite: ortGroesse.breite, hoehe: Math.max(0, ortGroesse.hoehe - meldungenUnten) });
  const menueLage = $derived(auswahl ? lageAm(auswahl, menueGroesse, menueOrt, frei) : null);

  function quelle(): string {
    return pfad ?? '';
  }

  function einfuegen(): void {
    if (!flaeche) return;
    if (wahl.werkzeug !== 'lasso') wahl.werkzeug = 'lasso';
    flaeche.wahl = { ...flaeche.wahl, werkzeug: 'lasso' };
    if (!flaeche.einfuegen(quelle())) zeigen(T.schreibseite.ablageLeer);
  }

  function zeigen(text: string): void {
    hinweis = text;
    hinweisSichtbar = true;
    clearTimeout(hinweisUhr);
    hinweisUhr = setTimeout(() => (hinweisSichtbar = false), VORGABEN.ansicht.anzeigeMs);
  }

  /** Ein Schritt nach der gemeinsamen Regel: Leiste, Wischen und Tasten kommen alle hierher. */
  function blaettern(richtung: 1 | -1): void {
    if (kalU) return sicht.blaettern(richtung);
    if (istBuch) return buchSicht.blaettern(richtung);
    const s = schritt(lage, richtung);
    if (!s || !pfad) return;
    if (s.art === 'seite') flaeche?.seiteZeigen(s.seite);
    else if (heftU) void heftAktion.blaettern(pfad, richtung);
    else void handschrift.blaettern(pfad, richtung, s.ankunft);
  }

  function seiteAnfuegen(): void {
    if (bild.anfuegen === 'heft' && heftU) void heftAktion.seiteEinfuegen(heftU.heft.ordner, heftU.index + 1);
    else if (bild.anfuegen === 'blatt') flaeche?.seiteAnfuegen();
  }

  function wegwischen(): void {
    if (pfad) void handschrift.offenesBlattWegwischen(pfad);
  }

  // Meldungen stehen über der Leiste zum Blättern, nie auf ihr: Die Leiste meldet sich als Leiste am unteren Rand an
  // (`use:leisteUnten` in BlaetterLeiste). `blaetternPlatz` misst die Leiste samt Abständen für die Fläche.
  let blaetternPlatz = $state(0);

  // Geöffnet über einen Link mit Seite (`#Seite 3`, wie beim Heft): Den Anker nimmt die Schreibseite wie ein
  // Editor genau einmal. Er kommt erst nach dem Wechsel des Dokuments, also womöglich nach dem Aufbau der Fläche.
  $effect(() => {
    const f = flaeche;
    const anker = sitzung.anker;
    if (!f || anker === undefined) return;
    sitzung.anker = undefined;
    const seite = seiteAusAnker(anker);
    if (seite !== undefined) f.seiteZeigen(seiteAusZiel(seite, f.seiten));
  });

  // Ein Finger blättert waagrecht, wo es weitergeht (auch in der Lesefassung).
  $effect(() => {
    const f = flaeche;
    if (f) f.gesten.einstellung.blaettern = kalU ? true : !istBuch && bild.wischen;
  });

  // Die Seite rollt bis über die Leiste zum Blättern, damit ihre letzte Zeile frei liegt.
  $effect(() => {
    const f = flaeche;
    // Im Kalender schwebt die Werkzeugleiste über dem Buch, sie nimmt ihm keinen Platz.
    if (f) f.platzUnten = kalU ? 0 : leiste ? blaetternPlatz : 0;
  });

  // Kalender (Entwurf Kalender 01): das Buch liegt auf dem Tisch, rechts frei für die Monatsregister, hochkant
  // unten für die Punkte unter dem Blatt; die Werkzeuge schweben darüber. Am Telefon bleibt ein schmaler Rand.
  const KAL_TELEFON = 520;
  const kalTelefon = $derived(ortGroesse.breite > 0 && ortGroesse.breite <= KAL_TELEFON);
  let papierLage = $state<PapierRahmen | null>(null);
  $effect(() => {
    const f = flaeche;
    if (!f) return;
    const hoch = ortGroesse.breite > 0 && ortGroesse.breite < ortGroesse.hoehe;
    f.papierRand = !kalU ? null
      : kalTelefon ? { oben: 8, rechts: 8, unten: 8, links: 8 }
      : hoch ? { oben: 14, rechts: 54, unten: 62, links: 26 }
      : { oben: 18, rechts: 64, unten: 18, links: 30 };
  });

  // Buchseite: Auf der ganzen Seite schreibt nichts, dort öffnet ein Tipp eine Kachel. Das Bild folgt dem Maßstab.
  $effect(() => {
    if (flaeche && istBuch) flaeche.lesen = lesen || !buchSicht.kachel;
  });
  $effect(() => {
    void buchSicht.ansicht.fach;
    if (istBuch) untrack(() => void buchSicht.bildNachfuehren());
  });

  // Wahl der Leiste und "Mit Maus zeichnen" gehen sofort an die Fläche.
  $effect(() => {
    const f = flaeche;
    if (!f) return;
    if (kalU) {
      // Im Kalender nur Füller, Textmarker, Radierer und Auswählen, mit Tinte und Marker der Kalenderwahl.
      const k = einstellungen.kalender;
      const art = k.werkzeug === 'marker' ? 'marker' : 'fueller';
      f.wahl = {
        werkzeug: k.werkzeug, farbe: art === 'marker' ? k.marker : k.tinte, staerke: werteVon(wahl, art).staerke, radierer: wahl.radierer,
        nurMarker: false, formArt: wahl.formArt, fuellung: false,
      };
      f.formenHalten = false;
      f.zeichenhilfe = null;
    } else {
      f.wahl = {
        werkzeug: wahl.werkzeug, ...stiftWahl, radierer: wahl.radierer, nurMarker: wahl.nurMarker,
        formArt: wahl.formArt, fuellung: wahl.formFuellung,
      };
      f.formenHalten = wahl.formenHalten;
      if (!lesen) f.zeichenhilfe = zeichenhilfe;
    }
    f.werkzeugGesetzt();
    f.mausZeichnet = maus && wahl.mausZeichnet;
  });

  // "Kalender gestalten" aus dem Menü des Kopfs: der gemeinsame Dialog (wie beim Anlegen).
  $effect(() => {
    if (!sicht.gestalten || !kalU) return;
    sicht.gestalten = false;
    dialogOeffnen({ art: 'kalender', ordner: kalU.ordner });
  });

  // Aus der Suche hierher gewechselt: der gesuchte Eintrag geht auf, sobald der Kalender gelesen ist.
  const kalBereit = $derived(!!kalU);
  $effect(() => {
    if (kalBereit) untrack(() => sicht.ankunftEintrag());
  });

  // Papier des Kalenders: die Doppelseite, hochkant nur eine Hälfte (beim Blättern die, auf der man ankommt).
  $effect(() => {
    const f = flaeche;
    const u = kalU;
    const a = kalAufbau;
    if (!f || !u || !a) return;
    const svg = doppelseitenSvg(a, { ...bildDaten(u.angaben, kalWorte), buch: true, ...(lesen ? { schrift: TELEFON_SCHRIFT } : {}) });
    const hoch = ortGroesse.breite > 0 && ortGroesse.breite < ortGroesse.hoehe;
    const h = hoch ? (f.haelfte ?? ankunftNehmen()) : null;
    f.eigenesPapier(() => svg, h);
    sicht.haelfte = h;
  });

  function tasten(e: KeyboardEvent): void {
    if (!flaeche) return;
    const ziel = e.target as HTMLElement | null;
    if (ziel?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
    const mod = e.metaKey || e.ctrlKey;
    if (kalU && !mod && !e.altKey && !auswahl) {
      // Kalender: Pfeile blättern, E für einen Eintrag, T für heute.
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        blaettern(e.key === 'ArrowRight' ? 1 : -1);
        return;
      }
      if (!e.shiftKey && (e.key === 'e' || e.key === 'E') && kalSchreiben) {
        e.preventDefault();
        sicht.neuerEintrag();
        return;
      }
      if (!e.shiftKey && (e.key === 't' || e.key === 'T')) {
        e.preventDefault();
        sicht.heute();
        return;
      }
    }
    if (!mod && !e.altKey && (e.key === 'PageDown' || e.key === 'PageUp')) {
      // Blättern geht auch in der Lesefassung.
      e.preventDefault();
      blaettern(e.key === 'PageDown' ? 1 : -1);
      return;
    }
    if (lesen) return;
    const taste = e.key.toLowerCase();
    if (mod && !e.shiftKey && !e.altKey && ['c', 'x', 'v', 'a'].includes(taste)) {
      if (taste === 'v') {
        e.preventDefault();
        einfuegen();
      } else if (taste === 'a') {
        e.preventDefault();
        wahl.werkzeug = 'lasso';
        flaeche.wahl = { ...flaeche.wahl, werkzeug: 'lasso' };
        flaeche.allesWaehlen();
      } else if (auswahl) {
        e.preventDefault();
        if (taste === 'c') flaeche.auswahlKopieren(quelle());
        else flaeche.auswahlAusschneiden(quelle());
      }
      return;
    }
    if (formWahl && !mod && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault();
      flaeche.formen.loeschen();
      return;
    }
    if (formWahl && e.key === 'Escape') {
      e.preventDefault();
      flaeche.formen.abwaehlen();
      return;
    }
    if (auswahl && !mod && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault();
      flaeche.auswahlLoeschen();
      return;
    }
    if (auswahl && e.key === 'Escape') {
      e.preventDefault();
      flaeche.auswahlAufheben();
      return;
    }
    if (mod && taste === 'z') {
      e.preventDefault();
      if (e.shiftKey) flaeche.wiederholen();
      else flaeche.rueckgaengig();
    } else if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      flaeche.wiederholen();
    }
  }

  /** Womit im Kalender vor dem Radierer geschrieben wurde (Doppeltippen wechselt dorthin zurück). */
  let kalenderStift: typeof einstellungen.kalender.werkzeug = 'fueller';

  onMount(() => {
    const meinDok = dokumente.zustand.aktuell;
    schreibzustand.unlesbar = false;
    sitzung.leisteAufSchreibseite = false;
    const r = blattLesen(meinDok?.text ?? '');
    if (!r.ok) {
      schreibzustand.unlesbar = true;
      return;
    }
    const f = new Schreibflaeche(
      flaecheEl,
      r.blatt,
      { werkzeug: wahl.werkzeug, ...flaechenStift(wahl), radierer: wahl.radierer },
      {
        geaendert: aenderungMelden, zustand: () => schreibzustand.geaendert(), hinweis: zeigen, blaettern, auswahl: (r) => (auswahl = r), form: (w) => (formWahl = w),
        gezeichnet: (art) => {
          if (!kalU) benutzt(wahl, wahlVon(art, werteVon(wahl, art)));
        },
        radiererWechsel: () => {
          if (!wahl.doppelTippen) return false;
          const k = einstellungen.kalender;
          const radiert = (kalU ? k.werkzeug : wahl.werkzeug) === 'radierer';
          if (kalU) {
            if (!radiert) kalenderStift = k.werkzeug;
            k.werkzeug = radiert ? kalenderStift : 'radierer';
          } else wahl.werkzeug = radiert ? wahl.letzterStift : 'radierer';
          zeigen(radiert ? T.stifte.stift : T.schreibseite.radierer);
          return true;
        },
        papierLage: (lage) => (papierLage = lage),
        buchAnsicht: (a) => (buchSicht.ansicht = a),
        vomBlatt: (strich) => {
          const ok = vomBlattNehmen(wahl, strich);
          if (ok) zeigen(T.stifte.vomBlatt);
          return ok;
        },
      },
      { lesen, mausZeichnet: maus && wahl.mausZeichnet },
    );
    // Zurückgeblättert aus dem Stapel: auf der letzten Seite ankommen.
    const ziel = meinDok?.pfad ? seitenzielNehmen(meinDok.pfad) : undefined;
    if (ziel !== undefined) f.seiteZeigen(seiteAusZiel(ziel, f.seiten));
    // Lineal und Geodreieck: Finger und Maus bewegen sie über die Fläche, der Stift legt Striche an ihre Kante.
    if (!lesen) f.zeichenhilfe = zeichenhilfe;
    // Getippte Einträge im Kalender gehen mit derselben Taste zurück wie Striche.
    const abKalender = kalU && !lesen ? kalenderSchritteAnmelden(f, (schritt) => f.nebenSchritt(schritt)) : () => {};
    flaeche = f;
    schreibzustand.flaeche = f;
    // Text von außen und die Speichermarke des Verlaufs ("Nicht speichern").
    const bindung = new Dokumentbindung(f, dokumente, ereignisse);
    const abText = reinTextAnmelden({ holen: () => bindung.text(), setzen: (text) => bindung.vonAussen(text) });
    const abVerlassen = vorVerlassenAnmelden({ abschliessen: () => f.laufendAbschliessen() });
    const abHand = lesen ? () => {} : handAufTastenAbweisen(flaecheEl, () => f.gesten.schreibt);
    window.addEventListener('keydown', tasten);
    // Neues Farbschema (Hell, Dunkel, System): Kacheln in den neuen Farben.
    const schema = new MutationObserver(() => f.farbenNeu());
    schema.observe(document.documentElement, { attributes: true, attributeFilter: ['data-schema'] });
    return () => {
      // Abbau, während das Dokument offen bleibt (Begriffe): laufenden Strich übernehmen und den Stand festhalten.
      const doc = dokumente.zustand.aktuell;
      if (doc && doc === meinDok && !lesen) {
        f.laufendAbschliessen();
        const text = blattSchreiben(f.blatt);
        if (text !== bindung.geladenAls && text !== doc.text) {
          dokumente.geaendert(() => text);
          void dokumente.sichernWennAutomatisch();
        }
      }
      abText();
      abKalender();
      bindung.abmelden();
      abVerlassen();
      abHand();
      schema.disconnect();
      window.removeEventListener('keydown', tasten);
      clearTimeout(hinweisUhr);
      f.zerstoeren();
      buchSicht.zerstoeren();
      if (schreibzustand.flaeche === f) schreibzustand.flaeche = null;
    };
  });
</script>

<div class="schreibseite" data-lesen={lesen ? 'ja' : 'nein'} class:kalender={!!kalU} class:buch={istBuch} class:dunkel={anzeige.dunkel}>
  {#if kalU}
    <KalenderKopf {sicht} />
  {:else}
    <SchreibLeiste {flaeche} {lesen} unlesbar={schreibzustand.unlesbar} {kannZurueck} {kannVor} {ablageVoll} {einfuegen} bind:schalter buch={istBuch ? buchSicht : undefined} />
  {/if}
  <div class="ort" bind:this={ortEl} bind:clientWidth={ortGroesse.breite} bind:clientHeight={ortGroesse.hoehe}>
    {#if schreibzustand.unlesbar}
      <p class="unlesbar">{T.schreibseite.unlesbar}</p>
    {/if}
    <div class="flaeche" bind:this={flaecheEl} aria-label={T.schreibseite.flaeche} role="img" hidden={schreibzustand.unlesbar}></div>
    {#if kalU && kalAufbau && !schreibzustand.unlesbar}<KalenderEbene {sicht} aufbau={kalAufbau} {flaeche} schreiben={kalSchreiben} />{/if}
    {#if kalU && !schreibzustand.unlesbar}<KalenderRand {sicht} lage={papierLage} haelfte={sicht.haelfte} telefon={kalTelefon} />{/if}
    {#if istBuch && flaeche}
      {#if buchSicht.bildFehler}
        <div class="buchfehler kt-schwebend" role="alert">
          <span>{buchSicht.bildFehler}</span>
          <button class="kt-knopf" onclick={() => void buchSicht.bildNachfuehren()}>{T.buchseite.nochmal}</button>
        </div>
      {/if}
      {#if !lesen}
        {#if !buchSicht.kachel}<BuchEbene sicht={buchSicht} {flaeche} />{/if}
        <BuchFuss sicht={buchSicht} />
      {/if}
    {/if}
    {#if !kalU && !lesen && !schreibzustand.unlesbar && (!istBuch || buchSicht.kachel)}<Zeichenhilfe untenFrei={leiste ? blaetternPlatz : 0} />{/if}
    {#if auswahl && menueLage && !lesen}
      <div class="auswahlmenue kt-schwebend kt-leiste kt-nicht-drucken" role="toolbar" aria-label={T.schreibseite.auswahl}
        use:meldungenAusweichen={{ unten: RAHMEN_UNTEN, beiFrei: (px) => (meldungenUnten = px) }}
        bind:clientWidth={menueGroesse.breite} bind:clientHeight={menueGroesse.hoehe} style:left={`${menueLage.x}px`} style:top={`${menueLage.y}px`}>
        {#each auswahlFarben as t (t.id)}
          {@const name = farbName(t.id)}
          <button class="kt-symbolknopf" class:aktiv={auswahlFarbe === t.id} aria-pressed={auswahlFarbe === t.id} title={name} aria-label={name}
            onclick={() => flaeche?.auswahlFaerben(t.id)}><span class="farbe" style:background={`var(--kt-${t.id})`}></span></button>
        {/each}
        <span class="kt-trenner-senkrecht" aria-hidden="true"></span>
        {#each ['Fein', 'Mittel', 'Breit'] as s, i (s)}
          {@const name = T.schreibseite.staerken[s] ?? s}
          <button class="kt-symbolknopf" class:aktiv={auswahlStufe === i} aria-pressed={auswahlStufe === i} title={name} aria-label={name}
            onclick={() => flaeche?.auswahlStaerke(i)}><span class="staerke" style:--d={`${PUNKTE[i]}px`}></span></button>
        {/each}
        <span class="kt-trenner-senkrecht" aria-hidden="true"></span>
        <button class="kt-symbolknopf" title={T.schreibseite.kopieren} aria-label={T.schreibseite.kopieren} onclick={() => flaeche?.auswahlKopieren(quelle())}><i class="fa-solid fa-copy"></i></button>
        <button class="kt-symbolknopf" title={T.schreibseite.ausschneiden} aria-label={T.schreibseite.ausschneiden} onclick={() => flaeche?.auswahlAusschneiden(quelle())}><i class="fa-solid fa-scissors"></i></button>
        <button class="kt-symbolknopf" title={T.schreibseite.duplizieren} aria-label={T.schreibseite.duplizieren} onclick={() => flaeche?.auswahlDuplizieren()}><i class="fa-solid fa-clone"></i></button>
        <button class="kt-symbolknopf" title={T.schreibseite.loeschen} aria-label={T.schreibseite.loeschen} onclick={() => flaeche?.auswahlLoeschen()}><i class="fa-solid fa-trash-can"></i></button>
        {#if DIENSTE_ANGEBOTEN && kalU && kalAufbau && kalSchreiben && auswahl && flaeche?.gewaehlt.length}
          <span class="kt-trenner-senkrecht" aria-hidden="true"></span>
          <button class="kt-symbolknopf" title={T.kalender.schrift.knopf} aria-label={T.kalender.schrift.knopf}
            onclick={() => flaeche && kalAufbau && void terminAusSchrift(sicht, flaeche.gewaehlt, kalAufbau)}><i class="fa-regular fa-calendar-plus"></i></button>
        {/if}
      </div>
    {/if}
    {#if formWahl && flaeche && !lesen}
      <FormMenue {flaeche} form={formWahl.form} rahmen={formWahl.rahmen} verbunden={formWahl.verbunden} ort={menueOrt} {frei} beiMeldungen={(px) => (meldungenUnten = px)} />
    {/if}
    <div class="anzeige" class:sichtbar={hinweisSichtbar} aria-live="polite">{hinweis}</div>
    {#if kalU}
      <KalenderWerkzeuge {sicht} {flaeche} {kannZurueck} schreiben={kalSchreiben} />
    {:else if leiste}
      <BlaetterLeiste {bild} {blaettern} anfuegen={seiteAnfuegen} wegwischen={umbaubar && umgebung ? wegwischen : undefined} bind:platz={blaetternPlatz} />
    {/if}
  </div>
</div>
{#if sicht.eintrag && kalU}
  <EintragDialog {sicht} onschliessen={() => (sicht.eintrag = null)} />
{/if}

<style>
  .schreibseite {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
    user-select: none;
    -webkit-user-select: none;
  }

  .farbe {
    display: block;
    width: 1.05rem;
    height: 1.05rem;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--kt-text) 14%, transparent);
  }
  .staerke { display: block; width: var(--d); height: var(--d); border-radius: 50%; background: currentColor; }

  /* ---------- Menü über der Auswahl des Lassos ---------- */
  .auswahlmenue {
    position: absolute;
    z-index: 6;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 3px;
    max-width: calc(100% - 16px);
    overflow-x: auto;
    scrollbar-width: none;
  }
  .auswahlmenue::-webkit-scrollbar { display: none; }
  .auswahlmenue .kt-symbolknopf { flex: none; width: max(var(--kt-knopf), var(--kt-tippziel)); height: max(var(--kt-knopf), var(--kt-tippziel)); touch-action: manipulation; }
  .auswahlmenue .kt-symbolknopf.aktiv { background: var(--kt-flaeche-aktiv); color: var(--kt-text); }

  /* ---------- Schreibfläche ---------- */
  .ort {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
    /* clip statt hidden: ein Sprung (scrollIntoView, Fokus) darf die Fläche nie selbst verschieben, nur die Ansicht. */
    overflow: hidden;
    overflow: clip;
    background: var(--kt-flaeche-leiste);
  }
  .flaeche { position: absolute; inset: 0; }
  .flaeche[hidden] { display: none; }
  /* Kalender: Tisch, Papier und Linien in den Farben des Entwurfs Kalender 01; das Buch wirft einen weichen Schatten. */
  .schreibseite.kalender {
    --kal-tisch: #e9ecf0; --kal-papier: #fdfcf7; --kal-papier-linie: #dfe3ea; --kal-papier-kopf: #1f2a44;
    --kal-heute: #1d63d8; --kal-feiertag: #c8352d; --kal-ecke: #dde2ea; --kal-punkt: #dde2ea; --kal-schatten: rgba(31, 42, 68, 0.16);
  }
  .schreibseite.kalender.dunkel {
    --kal-tisch: #0f1114; --kal-papier: #22252b; --kal-papier-linie: #343943; --kal-papier-kopf: #e6e8eb;
    --kal-heute: #6ea0f5; --kal-feiertag: #f08a83; --kal-ecke: #333a45; --kal-punkt: #333a45; --kal-schatten: rgba(0, 0, 0, 0.55);
  }
  .schreibseite.kalender .ort { background: var(--kal-tisch); }
  .schreibseite.kalender :global(.sf-blatt) { background: none; }
  .schreibseite.kalender :global(.sf-seite) { box-shadow: 0 16px 36px var(--kal-schatten); border-radius: 12px; }
  /* Buchseite (Entwurf Buchseiten 01): Tisch und Kacheln, blau offen, grün ausgefüllt. */
  .schreibseite.buch {
    --buch-tisch: #eceef1; --buch-offen: rgba(11, 96, 216, 0.13); --buch-fertig: rgba(31, 122, 58, 0.15); --buch-offen-voll: #0b60d8; --buch-fertig-voll: #1f7a3a;
  }
  .schreibseite.buch.dunkel { --buch-tisch: #101216; --buch-offen: rgba(110, 160, 245, 0.24); --buch-fertig: rgba(60, 170, 95, 0.3); }
  .schreibseite.buch .ort { background: var(--buch-tisch); }
  .schreibseite.buch :global(.sf-seite) { box-shadow: var(--kt-schatten); background: #fff; }
  .schreibseite.buch :global(.sf-blatt) { background: none; }
  :global(.sf-buch) { position: absolute; left: 0; top: 0; width: 100%; pointer-events: none; }
  :global(.sf-buch img) { position: absolute; inset: 0; width: 100%; height: 100%; }
  /* Im Dunkeln leuchtet das Papier nicht. */
  .schreibseite.buch.dunkel :global(.sf-buch)::after { content: ''; position: absolute; inset: 0; background: rgba(0, 0, 0, 0.12); }
  .buchfehler {
    position: absolute;
    left: 50%;
    top: 30%;
    z-index: 6;
    transform: translateX(-50%);
    display: grid;
    justify-items: center;
    gap: var(--kt-abstand-3);
    width: min(26rem, calc(100% - 32px));
    padding: var(--kt-abstand-4);
    text-align: center;
  }
  .unlesbar { margin: var(--kt-abstand-6) auto; max-width: 28rem; padding: 0 var(--kt-abstand-4); color: var(--kt-text-gedimmt); text-align: center; }
  .anzeige {
    position: absolute;
    top: calc(max(var(--kt-tippziel), 1.75rem) + var(--kt-abstand-2));
    left: 50%;
    z-index: 6;
    transform: translateX(-50%);
    padding: var(--kt-abstand-1) var(--kt-abstand-3);
    border-radius: 4px;
    background: var(--kt-flaeche-schwebend);
    color: var(--kt-text);
    box-shadow: var(--kt-schatten);
    font-size: 0.85rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    opacity: 0;
    transition: opacity 0.15s;
    pointer-events: none;
  }
  .anzeige.sichtbar { opacity: 1; }
  /* Schichten der Fläche (flaeche.ts baut sie): Papier und Tinte, entstehender Strich, Radierer. */
  .flaeche :global(.sf-flaeche), :global(.sf-flaeche) {
    overflow: hidden;
    overflow: clip;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    cursor: crosshair;
  }
  .schreibseite[data-lesen='ja'] :global(.sf-flaeche) { cursor: grab; }
  :global(.sf-welt) { position: absolute; left: 0; top: 0; transform-origin: 0 0; will-change: transform; }
  /* Das Blatt ist auf die offene Seite beschnitten (flaeche.ts), ihr Rand liegt als eigene Schicht darunter auf dem Tisch. */
  :global(.sf-blatt) { position: relative; background: var(--kt-flaeche-inhalt); }
  :global(.sf-blatt > svg) { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
  :global(.sf-seite) { position: absolute; left: 0; box-shadow: 0 0 0 1px var(--kt-linie); pointer-events: none; }
  :global(.sf-live), :global(.sf-hilfe), :global(.sf-kacheln), :global(.sf-vorne) { pointer-events: none; }
  /* Kacheln (kacheln.ts): im Blatt, abgeschnitten an seinem Rand; der Vordergrund liegt in Größe der Fläche darüber. */
  :global(.sf-kacheln) { position: absolute; inset: 0; overflow: hidden; }
  :global(.sf-kachel) { position: absolute; display: block; }
  :global(.sf-kachel[hidden]) { display: none; }
  :global(.sf-vorne) { position: absolute; inset: 0; width: 100%; height: 100%; }
  :global(.sf-lasso), :global(.sf-auswahl) {
    fill: var(--kt-auswahl);
    stroke: var(--kt-akzent);
    stroke-width: 1.25;
    stroke-dasharray: 6 4;
    vector-effect: non-scaling-stroke;
  }
  :global(.sf-lasso) { fill-opacity: 0.6; }
  :global(.sf-lasso[hidden]), :global(.sf-auswahl[hidden]) { display: none; }
  :global(.sf-flaeche[data-werkzeug='lasso']) { cursor: default; }
  :global(.sf-getroffen) { opacity: 0.22; }
  /* Klein gezoomt tritt das Papier zurück, nur nicht im Kalender: Dort ist das Gedruckte der Inhalt. */
  .schreibseite:not(.kalender, .buch) :global(.sf-flaeche[data-klein='ja'] .sf-papier) { opacity: 0.5; }
  :global(.sf-radierer) {
    fill: color-mix(in srgb, var(--kt-text) 6%, transparent);
    stroke: var(--kt-symbol);
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
  }
  :global(.sf-radierer[hidden]) { display: none; }
  /* Formen: gewählt mit gestricheltem Rahmen und runden Griffen, ohne Schein. */
  :global(.sf-formrahmen) { fill: none; stroke: var(--kt-akzent); stroke-width: 1.25; stroke-dasharray: 6 4; vector-effect: non-scaling-stroke; }
  :global(.sf-griff) { fill: var(--kt-flaeche-inhalt); stroke: var(--kt-akzent); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
  :global(.sf-griff.sf-verbunden) { fill: var(--kt-akzent); }
  :global(.sf-drehgriff) { fill: var(--kt-akzent); }
  :global(.sf-flaeche[data-werkzeug='formen']) { cursor: crosshair; }
</style>
