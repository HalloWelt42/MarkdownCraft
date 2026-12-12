<!--
  Bereich Handschrift (Adresse `~handschrift`,, Stufe 3 und 4) nach dem Entwurf: lose Blätter, Stapel und Hefte
  als Kacheln mit Bildvorschau; mit `pfad` eines Stapels (`~handschrift/<Stapel>`) dessen Blätter, mit `pfad` eines
  Hefts dessen Seitenübersicht (Seiten in der Reihenfolge des Hefts, dahinter "Seite anfügen"). Kopf mit Sortieren und
  "Neu" (ein Tipp legt ein Blatt an und öffnet es, der Pfeil daneben bietet auch Stapel und Heft an). Eine Kachel
  öffnet mit einem Tipp; "Mehr" bietet Umbenennen, Auf Stapel legen bzw. Vom Stapel lösen und den Papierkorb, im Heft
  Seite davor oder danach einfügen, eine Stelle nach vorn oder hinten und den Papierkorb der Seite.

  Gesten (`kartengeste.ts`): Finger lange drücken und ziehen, Maus und Stift ziehen. Auf die Mitte einer Stapelkachel
  gezogen liegt ein Blatt auf dem Stapel, davor oder dahinter ordnet es um (nur in der eigenen Reihenfolge). Waagrecht
  gewischt geht ein Blatt sofort in den Papierkorb (Rückgängig in der Meldung), Stapel, Heft und Seite eines Hefts nach
  Bestätigung. Im Heft ordnet Ziehen die Seiten um. Am Telefon nur lesen: ohne Anlegen, Menü, Ziehen und Wischen.
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import { VORGABEN } from '../../handschrift/vorgaben';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { sortieren, SORTIERUNGEN, wirksameSortierung, type BereichEintrag, type BlattEintrag, type Sortierung, type StapelEintrag } from '../../kern/handschrift';
  import { hefte } from './hefte.svelte';
  import * as heftAktion from './heft';
  import HeftAnlegen from './HeftAnlegen.svelte';
  import { HANDSCHRIFT_ORDNER, verbinden } from '../../kern/pfade';
  import { T } from '../../texte/huelle';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import Sonderkopf from '../kopf/Sonderkopf.svelte';
  import { handschriftAdresse, seitenAdresse } from '../dienste/adresse.svelte';
  import * as aktion from '../dienste/aktionen';
  import { istTelefon } from '../schreibseite/geraet';
  import { zeigerArt } from '../../handschrift/eingabe/zeiger';
  import * as dienst from './dienst';
  import Kachel, { type KachelZiel } from './Kachel.svelte';
  import { KartenGeste } from './kartengeste';

  let { pfad }: { pfad?: string } = $props();

  const B = VORGABEN.bereich;
  const lesen = istTelefon();
  const bereich = $derived(arbeitsbereich.zustand.bereich);
  /** Anlegen, Umbenennen, Verschieben und Papierkorb, wo geschrieben wird; ohne Netz merkt ein zentraler Bereich sie vor. */
  const anlegbar = $derived(!lesen && !!bereich?.faehigkeiten.ordner && !!bereich?.faehigkeiten.schreiben);
  const sorte = $derived(einstellungen.schreibseite.sortierung);

  /** Offenes Heft oder offener Stapel (mit `pfad`), sonst der ganze Bereich; `fehlt` nennt einen unbekannten Pfad. */
  const ordner = $derived(pfad ? verbinden(HANDSCHRIFT_ORDNER, pfad) : undefined);
  const heft = $derived(ordner ? dienst.sichtbaresHeft(ordner) : undefined);
  const stapel = $derived(ordner && !heft ? dienst.sichtbarerStapel(ordner) : undefined);
  const fehlt = $derived(!!pfad && !stapel && !heft);
  /** Seiten des Hefts in seiner Reihenfolge, benannt nach ihrer Stelle ("Seite 3"). */
  const seiten = $derived<BlattEintrag[]>(heft ? hefte.seiten(heft).map((b, i) => ({ ...b, titel: T.handschrift.seite(i + 1) })) : []);
  const alle = $derived<BereichEintrag[]>(heft ? seiten : stapel ? stapel.blaetter : dienst.sichtbareEintraege());
  /** Was die Übersicht zeigt; nur in der eigenen Reihenfolge lässt sich umordnen, ein Heft hat nur seine. */
  const wirksam = $derived<Sortierung>(heft ? 'eigene' : wirksameSortierung(sorte, !!stapel));
  const liste = $derived(heft ? alle : sortieren(alle, wirksam, (p) => arbeitsbereich.geaendert(p)));
  const stapelListe = $derived(stapel || heft ? [] : alle.filter((e): e is StapelEintrag => e.art === 'stapel'));
  const sortierungen = $derived(SORTIERUNGEN.filter((s) => !stapel || s !== 'art'));
  let heftDialog = $state(false);

  let neuId = $state<string | null>(null);
  let umbenennenId = $state<string | null>(null);
  let menue = $state<{ art: 'sortieren' | 'neu' | 'karte'; anker: HTMLElement; eintrag?: BereichEintrag } | null>(null);
  let raster = $state<HTMLElement | null>(null);
  let rollbereich = $state<HTMLElement | null>(null);

  // ---------- Öffnen und Anlegen ----------

  let klickSperreBis = 0;

  function oeffnen(e: BereichEintrag): void {
    if (Date.now() < klickSperreBis || umbenennenId === e.id) return;
    if (e.art === 'blatt') void dienst.blattOeffnen(e);
    else if (e.art === 'heft') void heftAktion.heftEintragOeffnen(e);
    else void dienst.stapelOeffnen(e);
  }

  function hrefVon(e: BereichEintrag): string | undefined {
    if (e.art === 'blatt') return seitenAdresse(e.datei);
    const erstes = e.art === 'stapel' ? e.blaetter[0] : hefte.seiten(e)[0];
    return erstes ? seitenAdresse(erstes.datei) : handschriftAdresse(pfadImBereich(e.ordner));
  }

  /** Stelle einer Seite in der Seitenübersicht des Hefts (0 vorn). */
  function stelle(e: BereichEintrag): number {
    return seiten.findIndex((b) => b.id === e.id);
  }

  function neuesHeft(): void {
    menue = null;
    heftDialog = true;
  }

  function seiteAnfuegen(index = seiten.length): void {
    menue = null;
    if (heft) void heftAktion.seiteEinfuegen(heft.ordner, index);
  }

  function pfadImBereich(ordner: string): string {
    return ordner.slice(HANDSCHRIFT_ORDNER.length + 1);
  }

  function neuesBlatt(): void {
    menue = null;
    void dienst.neuesBlatt(stapel);
  }

  async function neuerStapel(blatt?: BlattEintrag): Promise<void> {
    menue = null;
    const id = await dienst.neuerStapel();
    if (!id) return;
    let ziel = id;
    if (blatt) {
      const s = dienst.sichtbarerStapel(id);
      if (s && (await dienst.aufStapelLegen(blatt, s))) ziel = dienst.sichtbarerStapel(id)?.id ?? id;
    }
    neuId = ziel;
    umbenennenId = ziel;
  }

  async function umbenannt(e: BereichEintrag, titel: string | null): Promise<void> {
    umbenennenId = null;
    if (titel && titel !== e.titel) await dienst.umbenennen(e, titel);
    neuId = null;
  }

  function sortierungWaehlen(s: Sortierung): void {
    einstellungen.schreibseite.sortierung = s;
    menue = null;
  }

  /** Erst handeln, dann das Menü schließen: Sein Eintrag gilt nur, solange es offen ist. */
  function tun(handlung: () => unknown): void {
    const erg = handlung();
    menue = null;
    void erg;
  }

  // ---------- Ziehen und Wischen ----------

  let zug: { el: HTMLElement; eintrag: BereichEintrag; id: number; start: { x: number; y: number } } | null = null;
  /** Zuletzt aufgesetzter Zeiger: Lange drücken mit dem Finger öffnet kein Kontextmenü des Systems. */
  let letzteArt = '';
  let uhr: ReturnType<typeof setTimeout> | undefined;
  let zielId = $state<string | null>(null);
  let zielArt = $state<KachelZiel>(null);
  let ablage: { art: 'stapel'; e: StapelEintrag } | { art: 'reihe'; e: BereichEintrag; davor: boolean } | null = null;
  let schild = $state<{ text: string; gesperrt: boolean; x: number; y: number } | null>(null);

  /** Seite im Heft vor oder hinter eine andere gezogen: neue Stelle in der Reihenfolge ohne sie selbst gezählt. */
  function seiteUmstellen(e: BlattEintrag, ziel: BereichEintrag, davor: boolean): Promise<boolean> {
    const ohne = seiten.filter((b) => b.id !== e.id);
    const index = ohne.findIndex((b) => b.id === ziel.id) + (davor ? 0 : 1);
    return heftAktion.seiteVerschieben(e.datei, index);
  }

  function zielSetzen(id: string | null, art: KachelZiel): void {
    zielId = id;
    zielArt = art;
  }

  function zielBestimmen(x: number, y: number): void {
    const z = zug;
    if (!z) return;
    const unter = document.elementsFromPoint(x, y)
      .map((el) => el.closest<HTMLElement>('[data-karte]'))
      .find((k) => k && k !== z.el);
    ablage = null;
    const e = unter ? alle.find((x) => x.id === unter.dataset.id) : undefined;
    if (!unter || !e) {
      zielSetzen(null, null);
      schild = null;
      return;
    }
    const r = unter.getBoundingClientRect();
    const anteil = (x - r.left) / r.width;
    const ort = { x: x + 14, y: y + 18 };
    if (e.art === 'stapel' && anteil > B.stapelMitte.von && anteil < B.stapelMitte.bis) {
      if (z.eintrag.art !== 'blatt') {
        zielSetzen(e.id, 'gesperrt');
        schild = { text: T.handschrift.nurBlaetter, gesperrt: true, ...ort };
        return;
      }
      zielSetzen(e.id, 'ziel');
      ablage = { art: 'stapel', e };
      schild = { text: T.handschrift.aufStapelZiel(e.titel), gesperrt: false, ...ort };
      return;
    }
    if (wirksam !== 'eigene') {
      zielSetzen(null, null);
      schild = null;
      return;
    }
    const davor = anteil < 0.5;
    zielSetzen(e.id, davor ? 'davor' : 'danach');
    ablage = { art: 'reihe', e, davor };
    schild = { text: davor ? T.handschrift.vor(e.titel) : T.handschrift.nach(e.titel), gesperrt: false, ...ort };
  }

  const geste = new KartenGeste({
    ziehenBeginn: (x, y) => {
      const z = zug;
      if (!z) return;
      // Die gezogene Kachel wird um den Griffpunkt kleiner, damit das Ziel darunter sichtbar bleibt.
      const r = z.el.getBoundingClientRect();
      z.el.style.transformOrigin = `${x - r.left}px ${y - r.top}px`;
      z.el.classList.add('gezogen');
      try {
        raster?.setPointerCapture(z.id);
      } catch {
        // Zeiger schon weg: ohne Fangen weiter.
      }
    },
    ziehen: (x, y) => {
      const z = zug;
      if (!z) return;
      z.el.style.transform = `translate(${x - z.start.x}px, ${y - z.start.y}px) scale(0.55) rotate(2deg)`;
      zielBestimmen(x, y);
    },
    ziehenEnde: (ablegen) => {
      const z = zug;
      const wohin = ablage;
      zug = null;
      ablage = null;
      schild = null;
      zielSetzen(null, null);
      if (z) {
        z.el.classList.remove('gezogen');
        z.el.style.transform = '';
        z.el.style.transformOrigin = '';
      }
      if (!z || !ablegen || !wohin) return;
      if (wohin.art === 'stapel' && z.eintrag.art === 'blatt') void dienst.aufStapelLegen(z.eintrag, wohin.e);
      else if (wohin.art === 'reihe' && heft && z.eintrag.art === 'blatt') void seiteUmstellen(z.eintrag, wohin.e, wohin.davor);
      else if (wohin.art === 'reihe') void dienst.umordnen(z.eintrag, wohin.e, wohin.davor);
    },
    wischen: (dx) => {
      const z = zug;
      if (!z) return;
      z.el.style.transition = '';
      z.el.style.transform = `translateX(${dx}px)`;
      z.el.style.opacity = String(Math.max(0.3, 1 - Math.abs(dx) / 300));
    },
    wischenEnde: (weg) => {
      const z = zug;
      zug = null;
      if (!z) return;
      const el = z.el;
      const zurueck = () => {
        el.style.pointerEvents = '';
        el.style.transition = 'transform 0.15s, opacity 0.15s';
        el.style.transform = '';
        el.style.opacity = '';
        setTimeout(() => (el.style.transition = ''), 160);
      };
      if (!weg) return zurueck();
      const links = el.style.transform.includes('-');
      // Unsichtbar hinausgeschoben fängt die Kachel keine Tipps mehr ab (sie läge sonst über der Nachbarin).
      el.style.pointerEvents = 'none';
      el.style.transition = 'transform 0.2s ease-in, opacity 0.2s ease-in';
      el.style.transform = `translateX(${links ? -110 : 110}%)`;
      el.style.opacity = '0';
      setTimeout(async () => {
        const e = z.eintrag;
        const weg = heft && e.art === 'blatt' ? await heftAktion.seiteWegwerfen(e.datei) : await dienst.wegwerfen(e);
        if (!weg) zurueck();
      }, 200);
    },
    klickSperren: () => {
      klickSperreBis = Date.now() + B.klickSperreMs;
    },
  }, { ziehen: false, wischen: false });

  $effect(() => {
    geste.einstellung.ziehen = anlegbar;
    geste.einstellung.wischen = anlegbar;
  });

  function runter(e: PointerEvent): void {
    const t = e.target as HTMLElement;
    const el = t.closest<HTMLElement>('[data-karte]');
    if (!el || t.closest('[data-mehr], input') || zug) return;
    const eintrag = alle.find((x) => x.id === el.dataset.id);
    if (!eintrag) return;
    letzteArt = e.pointerType;
    zug = { el, eintrag, id: e.pointerId, start: { x: e.clientX, y: e.clientY } };
    clearTimeout(uhr);
    if (geste.runter(zeigerArt(e.pointerType), e.clientX, e.clientY, e.button)) uhr = setTimeout(() => geste.langGedrueckt(), B.ziehenNachMs);
  }

  function bewegt(e: PointerEvent): void {
    if (!zug || e.pointerId !== zug.id) return;
    geste.bewegt(e.clientX, e.clientY);
  }

  function hoch(e: PointerEvent): void {
    if (!zug || e.pointerId !== zug.id) return;
    clearTimeout(uhr);
    if (geste.zieht) e.preventDefault();
    geste.hoch();
    zug = null;
  }

  function abbruch(e: PointerEvent): void {
    if (!zug || e.pointerId !== zug.id) return;
    clearTimeout(uhr);
    geste.abbruch();
    zug = null;
  }

  // Am Rollbereich, den es immer gibt: Das Raster entsteht erst mit der ersten Kachel (leer geöffnet, Baum lädt noch).
  $effect(() => {
    const el = rollbereich;
    if (!el) return;
    // Beim Ziehen und Wischen rollt die Übersicht nicht mit; nicht passiv, sonst ließe sich das nicht verhindern.
    const touch = (e: TouchEvent) => {
      if (geste.aktiv) e.preventDefault();
    };
    const kontext = (e: Event) => {
      if ((e.target as HTMLElement).closest('[data-karte]') && letzteArt === 'touch') e.preventDefault();
    };
    el.addEventListener('touchmove', touch, { passive: false });
    el.addEventListener('contextmenu', kontext);
    return () => {
      el.removeEventListener('touchmove', touch);
      el.removeEventListener('contextmenu', kontext);
      clearTimeout(uhr);
    };
  });

  const vorher = $derived(stapel || heft ? [{ titel: T.handschrift.titel, href: handschriftAdresse(), oeffnen: () => void aktion.handschriftOeffnen() }] : []);
</script>

{#snippet rechts(knapp: boolean)}
  {#if !heft}
    <button class="kt-symbolknopf" class:aktiv={menue?.art === 'sortieren'} title={T.handschrift.sortiertNach(T.handschrift.sortierungen[wirksam])}
      aria-label={T.handschrift.sortiertNach(T.handschrift.sortierungen[wirksam])} aria-haspopup="menu" aria-expanded={menue?.art === 'sortieren'}
      onclick={(e) => (menue = menue?.art === 'sortieren' ? null : { art: 'sortieren', anker: e.currentTarget })}>
      <i class="fa-solid fa-arrow-down-wide-short"></i>
    </button>
  {/if}
  {#if anlegbar && !heft}
    <span class="neu" class:knapp>
      <button class="kt-knopf neu-blatt" title={T.handschrift.neuesBlatt} aria-label={T.handschrift.neuesBlatt} onclick={neuesBlatt}>
        <i class="fa-solid fa-plus"></i>{#if !knapp}<span>{T.handschrift.neu}</span>{/if}
      </button>
      {#if !stapel && anlegbar}
        <button class="kt-knopf neu-mehr" title={T.handschrift.neuMehr} aria-label={T.handschrift.neuMehr} aria-haspopup="menu"
          aria-expanded={menue?.art === 'neu'} onclick={(e) => (menue = menue?.art === 'neu' ? null : { art: 'neu', anker: e.currentTarget })}>
          <i class="fa-solid fa-chevron-down"></i>
        </button>
      {/if}
    </span>
  {/if}
{/snippet}

<Sonderkopf titel={heft ? heft.titel : stapel ? stapel.titel : T.handschrift.titel} symbol="fa-solid fa-signature" haus {vorher} {rechts} />

<div class="rollbereich" id="inhalt" tabindex="-1" bind:this={rollbereich}>
  <div class="spalte">
    {#if fehlt && pfad}
      <p class="hinweis">{T.handschrift.fehlt(pfad)}</p>
    {/if}
    {#if liste.length > 0}
      <div class="raster" role="list" bind:this={raster} onpointerdown={runter} onpointermove={bewegt} onpointerup={hoch} onpointercancel={abbruch}>
        {#each liste as e (e.id)}
          <div class="platz" role="listitem">
            <Kachel eintrag={e} href={hrefVon(e)} mitMenue={!lesen} seite={!!heft} neu={neuId === e.id} umbenennen={umbenennenId === e.id}
              ziel={zielId === e.id ? zielArt : null} oeffnen={() => oeffnen(e)}
              mehr={(anker) => (menue = { art: 'karte', anker, eintrag: e })} umbenannt={(t) => void umbenannt(e, t)} />
          </div>
        {/each}
        {#if heft && anlegbar}
          <!-- Wie im Entwurf: hinter der letzten Seite eine Kachel zum Anfügen, gleich hoch wie die Seiten. -->
          <div class="platz" role="listitem">
            <button class="anfuegen" onclick={() => seiteAnfuegen()}>
              <span class="anfuegen-bild"><i class="fa-solid fa-plus"></i></span>
              <span class="anfuegen-zeile">{T.handschrift.seiteAnfuegen}</span>
              <span class="anfuegen-meta"></span>
            </button>
          </div>
        {/if}
      </div>
    {:else if heft}
      <div class="leer">
        <i class="fa-solid fa-book"></i>
        <h2>{T.handschrift.heftLeer}</h2>
        {#if anlegbar}
          <div class="leer-knoepfe">
            <button class="kt-knopf" onclick={() => seiteAnfuegen()}><i class="fa-solid fa-plus"></i>{T.handschrift.seiteAnfuegen}</button>
          </div>
        {/if}
      </div>
    {:else}
      <div class="leer">
        <i class={stapel ? 'fa-solid fa-layer-group' : 'fa-solid fa-signature'}></i>
        <h2>{stapel ? T.handschrift.stapelLeer : T.handschrift.leer}</h2>
        {#if anlegbar}
          <div class="leer-knoepfe">
            <button class="kt-knopf" onclick={neuesBlatt}><i class="fa-regular fa-file"></i>{T.handschrift.blatt}</button>
            {#if !stapel && anlegbar}
              <button class="kt-knopf" onclick={() => void neuerStapel()}><i class="fa-solid fa-layer-group"></i>{T.handschrift.stapel}</button>
            {/if}
          </div>
        {:else if lesen}
          <p>{T.handschrift.leerLesen}</p>
        {/if}
      </div>
    {/if}
  </div>
</div>

{#if schild}
  <div class="kt-schwebend schild" class:gesperrt={schild.gesperrt} style:left={`${schild.x}px`} style:top={`${schild.y}px`}>{schild.text}</div>
{/if}

{#if menue?.art === 'sortieren'}
  <Schwebend anker={menue.anker} onschliessen={() => (menue = null)} lage="unten-rechts" beschriftung={T.handschrift.sortieren} klasse="kt-menue">
    <div class="kt-menue-kopf">{T.handschrift.sortieren}</div>
    {#each sortierungen as s (s)}
      <MenueEintrag klasse={{ aktiv: s === wirksam }} symbol={{ eigene: 'fa-solid fa-grip', zuletzt: 'fa-regular fa-clock', name: 'fa-solid fa-arrow-down-a-z', art: 'fa-solid fa-layer-group' }[s]}
        titel={T.handschrift.sortierungen[s]} haken={s === wirksam} role="menuitemradio" aria-checked={s === wirksam} onclick={() => sortierungWaehlen(s)} />
    {/each}
  </Schwebend>
{:else if menue?.art === 'neu'}
  <Schwebend anker={menue.anker} onschliessen={() => (menue = null)} lage="unten-rechts" beschriftung={T.handschrift.neu} klasse="kt-menue">
    <MenueEintrag symbol="fa-regular fa-file" titel={T.handschrift.blatt} role="menuitem" onclick={neuesBlatt} />
    <MenueEintrag symbol="fa-solid fa-layer-group" titel={T.handschrift.stapel} role="menuitem" onclick={() => void neuerStapel()} />
    <MenueEintrag symbol="fa-solid fa-book" titel={T.handschrift.heft} role="menuitem" onclick={neuesHeft} />
  </Schwebend>
{:else if menue?.art === 'karte' && menue.eintrag && heft && menue.eintrag.art === 'blatt'}
  <!-- Seite eines Hefts: einfügen, umstellen, Papierkorb; ohne Netz merkt ein zentraler Bereich es vor. -->
  {@const e = menue.eintrag}
  {@const i = stelle(e)}
  <Schwebend anker={menue.anker} onschliessen={() => (menue = null)} lage="unten-rechts" beschriftung={e.titel} klasse="kt-menue">
    <MenueEintrag symbol="fa-solid fa-pen-nib" titel={T.handschrift.oeffnen} role="menuitem" onclick={() => tun(() => oeffnen(e))} />
    {#if anlegbar}
      <hr class="kt-trenner" />
      <MenueEintrag symbol="fa-solid fa-arrow-left" titel={T.handschrift.seiteDavor} role="menuitem" onclick={() => seiteAnfuegen(i)} />
      <MenueEintrag symbol="fa-solid fa-arrow-right" titel={T.handschrift.seiteDanach} role="menuitem" onclick={() => seiteAnfuegen(i + 1)} />
      <hr class="kt-trenner" />
      <MenueEintrag symbol="fa-solid fa-angles-left" titel={T.handschrift.nachVorn} role="menuitem" disabled={i <= 0} onclick={() => tun(() => heftAktion.seiteVerschieben(e.datei, i - 1, true))} />
      <MenueEintrag symbol="fa-solid fa-angles-right" titel={T.handschrift.nachHinten} role="menuitem" disabled={i >= seiten.length - 1} onclick={() => tun(() => heftAktion.seiteVerschieben(e.datei, i + 1, true))} />
      <hr class="kt-trenner" />
      <MenueEintrag klasse="gefahr" symbol="fa-solid fa-trash-can" titel={T.handschrift.seitePapierkorb} role="menuitem" onclick={() => tun(() => heftAktion.seiteWegwerfen(e.datei))} />
    {/if}
  </Schwebend>
{:else if menue?.art === 'karte' && menue.eintrag}
  {@const e = menue.eintrag}
  <Schwebend anker={menue.anker} onschliessen={() => (menue = null)} lage="unten-rechts" beschriftung={e.titel} klasse="kt-menue">
    <MenueEintrag symbol="fa-solid fa-pen-nib" titel={T.handschrift.oeffnen} role="menuitem" onclick={() => tun(() => oeffnen(e))} />
    {#if e.art === 'heft'}
      <MenueEintrag symbol="fa-solid fa-table-cells-large" titel={T.handschrift.seitenuebersicht} role="menuitem" onclick={() => tun(() => heftAktion.seitenuebersicht(e))} />
    {/if}
    <!-- Umbauten wie bei Seiten, ohne Netz vorgemerkt; nur zum Lesen (Telefon) ausgeblendet. -->
    {#if anlegbar}
      <MenueEintrag symbol="fa-solid fa-i-cursor" titel={T.handschrift.umbenennen} role="menuitem" onclick={() => tun(() => (umbenennenId = e.id))} />
    {/if}
    {#if e.art === 'blatt' && !stapel && anlegbar}
      <hr class="kt-trenner" />
      <div class="kt-menue-kopf">{T.handschrift.aufStapel}</div>
      {#each stapelListe as s (s.id)}
        <MenueEintrag symbol="fa-solid fa-layer-group" titel={s.titel} role="menuitem" onclick={() => tun(() => dienst.aufStapelLegen(e, s))} />
      {/each}
      <MenueEintrag symbol="fa-solid fa-plus" titel={T.handschrift.neuerStapel} role="menuitem" onclick={() => void neuerStapel(e)} />
    {:else if e.art === 'blatt' && stapel && anlegbar}
      <hr class="kt-trenner" />
      <MenueEintrag symbol="fa-solid fa-arrow-up-from-bracket" titel={T.handschrift.vomStapel} role="menuitem" onclick={() => tun(() => dienst.vomStapelLoesen(e))} />
    {/if}
    {#if anlegbar}
      <hr class="kt-trenner" />
      <MenueEintrag klasse="gefahr" symbol="fa-solid fa-trash-can" titel={T.handschrift.papierkorb} role="menuitem" onclick={() => tun(() => dienst.wegwerfen(e))} />
    {/if}
  </Schwebend>
{/if}

{#if heftDialog}
  <HeftAnlegen onschliessen={() => (heftDialog = false)} />
{/if}

<style>
  .rollbereich { flex: 1; min-height: 0; overflow-x: hidden; overflow-y: auto; container: uebersicht / inline-size; }
  .spalte {
    max-width: calc(64rem + 2 * var(--kt-inhalt-rand));
    margin: 0 auto;
    padding: var(--kt-abstand-4) var(--kt-inhalt-rand) var(--kt-abstand-6);
  }
  @media (max-width: 48rem) {
    .spalte { padding-left: var(--kt-rand-telefon); padding-right: var(--kt-rand-telefon); }
  }
  /* Spalten mindestens 11rem: Papier und Zeit stehen in der Metazeile ungekürzt nebeneinander. */
  .raster { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 11rem), 1fr)); gap: var(--kt-abstand-3); }
  @container uebersicht (max-width: 30rem) {
    .raster { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--kt-abstand-2); }
  }
  .platz { display: flex; min-width: 0; }
  .platz > :global(.karte) { flex: 1; }
  .hinweis { color: var(--kt-text-gedimmt); }

  .neu { display: inline-flex; }
  .neu-blatt { gap: var(--kt-abstand-2); }
  .neu-blatt:not(:last-child) { border-top-right-radius: 0; border-bottom-right-radius: 0; }
  .neu-mehr { min-width: 0; padding: 0 var(--kt-abstand-2); margin-left: -1px; border-top-left-radius: 0; border-bottom-left-radius: 0; font-size: 0.7rem; }
  .neu.knapp .neu-blatt { min-width: max(var(--kt-knopf), var(--kt-tippziel)); padding: 0; justify-content: center; }

  .schild {
    position: fixed;
    z-index: 70;
    padding: var(--kt-abstand-1) var(--kt-abstand-2);
    border-radius: 4px;
    font-size: 0.8rem;
    font-weight: 600;
    pointer-events: none;
    white-space: nowrap;
  }
  .schild.gesperrt { color: var(--kt-gefahr); }

  /* "Seite anfügen" mit denselben Maßen wie eine Kachel (Bild 3:4, Titelzeile, Metazeile), damit die Reihe fluchtet. */
  .anfuegen {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    padding: var(--kt-abstand-2);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text-gedimmt);
    font: inherit;
    text-align: left;
  }
  @media (hover: hover) {
    .anfuegen:hover { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  }
  .anfuegen:focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .anfuegen-bild {
    display: flex;
    align-items: center;
    justify-content: center;
    aspect-ratio: 3 / 4;
    border-radius: 2px;
    background: var(--kt-flaeche-leiste);
    color: var(--kt-symbol);
    font-size: 1.5rem;
  }
  .anfuegen-zeile {
    display: flex;
    align-items: center;
    min-height: max(var(--kt-knopf), var(--kt-tippziel));
    margin-top: var(--kt-abstand-2);
    padding: 0 var(--kt-abstand-1);
    font-size: 0.95rem;
  }
  .anfuegen-meta { min-height: 1.25rem; }

  .leer { padding: var(--kt-abstand-6) 0; text-align: center; color: var(--kt-text-gedimmt); }
  .leer > i { font-size: 2.5rem; color: var(--kt-platzhalter); }
  .leer h2 { margin: var(--kt-abstand-3) 0 var(--kt-abstand-4); font-size: 1.1rem; font-weight: 500; color: var(--kt-text); }
  .leer p { margin: 0 auto; max-width: 24rem; font-size: 0.9rem; }
  .leer-knoepfe { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--kt-abstand-2); }
  .leer-knoepfe .kt-knopf { gap: var(--kt-abstand-2); }
</style>
