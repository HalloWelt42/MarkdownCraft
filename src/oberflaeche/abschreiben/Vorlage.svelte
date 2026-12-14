<!--
  Vorlage zum Abschreiben (Entwurf Abschreiben 01): oben der Kopf des Teils (Name der Vorlage zum Wechseln,
  Lineal, Maßstab, Blatt), darunter das ganze Blatt in den Farben des Schemas, das für sich rollt. Das Lineal liegt als
  Band über der Zeile, die abgeschrieben wird; bewegt es sich, rollt die Vorlage nach, damit die Zeile zu sehen bleibt
  (in der Mitschrift unten am Rand der Vorlage, direkt über der Schreibkante). Ein Tipp ins Blatt setzt das Lineal auf
  diese Zeile. Gelesen wird über die Ablage (jeder Speicher), neu, sobald sich die Datei ändert.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { blattLesen } from '../../handschrift/format/svg';
  import { vorlageSvg } from '../../handschrift/vorschau';
  import { zeilenVon, type Zeile } from '../../handschrift/zeilen';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { ABSCHREIBEN_GRENZEN, einstellungen } from '../../kern/einstellungen.svelte';
  import { T } from '../../texte/huelle';
  import { ART_SYMBOL } from '../logik/arten';
  import { abschrift, blattStelle, blattWechseln, linealAuf, mitschriftWirkt, teilungBeenden, zeilenGelesen } from '../zustand/abschreiben.svelte';

  type Stand = { art: 'laedt' } | { art: 'unlesbar' } | { art: 'da'; svg: string; breite: number; hoehe: number; grund: string; zeilen: Zeile[] };

  let stand = $state.raw<Stand>({ art: 'laedt' });
  let rollen = $state<HTMLDivElement>();
  let papier = $state<HTMLDivElement>();
  let kennungen = 0;

  const e = $derived(einstellungen.abschreiben);
  const datei = $derived(abschrift.datei);
  const geaendert = $derived(datei ? arbeitsbereich.geaendert(datei) : undefined);
  const stelle = $derived(blattStelle());
  const zeile = $derived(stand.art === 'da' ? stand.zeilen[abschrift.zeile] : undefined);
  const mitschrift = $derived(mitschriftWirkt());
  const Z = ABSCHREIBEN_GRENZEN.zoom;

  // Lesen, sobald Blatt oder Stand der Datei wechseln; eine Antwort zu einem anderen Blatt verfällt.
  $effect(() => {
    void geaendert;
    const ziel = datei;
    const bereich = arbeitsbereich.zustand.bereich;
    if (!ziel || !bereich) return;
    void (async () => {
      const r = await bereich.leseText(ziel);
      if (abschrift.datei !== ziel) return;
      const blatt = r.ok ? blattLesen(r.wert.text) : null;
      if (!blatt?.ok) {
        stand = { art: 'unlesbar' };
        zeilenGelesen([]);
        return;
      }
      const bild = vorlageSvg(blatt.blatt, `kt-vorlage-${++kennungen}`);
      const zeilen = zeilenVon(blatt.blatt);
      stand = { art: 'da', ...bild, zeilen };
      zeilenGelesen(zeilen);
    })();
  });

  // Nachführen: Die Zeile des Lineals bleibt zu sehen; in der Mitschrift steht sie unten, direkt über der Schreibkante.
  $effect(() => {
    void zeile;
    void e.zoom;
    void e.lineal;
    const unten = mitschrift;
    const ganz = stand.art === 'da' ? stand.hoehe : 0;
    void tick().then(() => {
      if (!rollen || !papier || !zeile || !ganz) return;
      // Ziel aus der Zeile gerechnet, nicht aus dem Band: das gleitet noch an seine neue Stelle.
      const p = papier.getBoundingClientRect();
      const papierOben = rollen.scrollTop + p.top - rollen.getBoundingClientRect().top;
      const oben = papierOben + (zeile.oben / ganz) * p.height;
      const hoehe = ((zeile.unten - zeile.oben) / ganz) * p.height;
      const ziel = unten ? oben + hoehe * 1.4 - rollen.clientHeight : oben - rollen.clientHeight * 0.3;
      rollen.scrollTo({ top: Math.max(0, ziel), behavior: 'smooth' });
    });
  });

  function zoomen(schritt: 1 | -1): void {
    e.zoom = Math.min(Z.max, Math.max(Z.min, e.zoom + schritt * Z.schritt));
  }

  /** Tipp ins Blatt: Das Lineal springt auf die Zeile unter dem Finger (die nächste mit Schrift). */
  function getippt(ev: MouseEvent): void {
    if (stand.art !== 'da') return;
    const flaeche = ev.currentTarget as HTMLElement;
    const y = ((ev.clientY - flaeche.getBoundingClientRect().top) / flaeche.offsetHeight) * stand.hoehe;
    const i = stand.zeilen.findIndex((z) => y < z.unten);
    linealAuf(i < 0 ? stand.zeilen.length - 1 : i);
  }

  function prozent(wert: number, ganz: number): string {
    return `${(wert / ganz) * 100}%`;
  }
</script>

<section class="vorlage kt-nicht-drucken" aria-label={T.abschreiben.vorlage}>
  <div class="teilkopf">
    <button class="dok" title={T.abschreiben.vorlageWechseln} onclick={(ev) => { abschrift.anker = ev.currentTarget; abschrift.wahlOffen = true; }}>
      <i class={ART_SYMBOL.handschrift}></i><span class="name">{abschrift.vorlage?.titel}</span><i class="fa-solid fa-chevron-down klein"></i>
    </button>
    <span class="luecke"></span>
    <button class="kt-symbolknopf" class:aktiv={e.lineal} aria-pressed={e.lineal} title={T.abschreiben.lineal} aria-label={T.abschreiben.lineal}
      onclick={() => (e.lineal = !e.lineal)}>
      <i class="fa-solid fa-ruler-horizontal"></i>
    </button>
    <button class="kt-symbolknopf" title={T.abschreiben.kleiner} aria-label={T.abschreiben.kleiner} disabled={e.zoom <= Z.min} onclick={() => zoomen(-1)}>
      <i class="fa-solid fa-minus"></i>
    </button>
    <span class="zoom">{e.zoom} %</span>
    <button class="kt-symbolknopf" title={T.abschreiben.groesser} aria-label={T.abschreiben.groesser} disabled={e.zoom >= Z.max} onclick={() => zoomen(1)}>
      <i class="fa-solid fa-plus"></i>
    </button>
    {#if stelle.anzahl > 1}
      <button class="kt-symbolknopf" title={T.abschreiben.voriges} aria-label={T.abschreiben.voriges} disabled={stelle.index === 0} onclick={() => blattWechseln(-1)}>
        <i class="fa-solid fa-chevron-left"></i>
      </button>
      <span class="blatt" title={T.abschreiben.blattVon(stelle.index + 1, stelle.anzahl)}><b>{stelle.index + 1}</b> / {stelle.anzahl}</span>
      <button class="kt-symbolknopf" title={T.abschreiben.naechstes} aria-label={T.abschreiben.naechstes} disabled={stelle.index >= stelle.anzahl - 1}
        onclick={() => blattWechseln(1)}>
        <i class="fa-solid fa-chevron-right"></i>
      </button>
    {/if}
    <!-- Schließen auch hier: Am iPad wandert die Wahl der Teilung bei Enge ins Seitenmenü. -->
    <button class="kt-symbolknopf" title={T.abschreiben.schliessen} aria-label={T.abschreiben.schliessen} onclick={teilungBeenden}>
      <i class="fa-solid fa-xmark"></i>
    </button>
  </div>
  <div class="rollen" bind:this={rollen}>
    {#if stand.art === 'da'}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class="papier" style:width="{e.zoom}%" style:background={stand.grund} bind:this={papier} onclick={getippt}>
        <!-- Das Band liegt unter Linien und Schrift (das Bild hat keinen deckenden Grund), die Marke darüber. -->
        {#if zeile}
          <div class="band" class:leer={!e.lineal} style:top={prozent(zeile.oben, stand.hoehe)}
            style:height={prozent(zeile.unten - zeile.oben, stand.hoehe)}></div>
        {/if}
        <div class="bild">{@html stand.svg}</div>
        {#if zeile && e.lineal}
          <span class="marke" style:top={prozent(zeile.oben, stand.hoehe)}>{T.abschreiben.zeile(abschrift.zeile + 1)}</span>
        {/if}
      </div>
    {:else}
      <p class="hinweis">{stand.art === 'laedt' ? T.abschreiben.laedt : T.abschreiben.unlesbar}</p>
    {/if}
  </div>
</section>

<style>
  .vorlage {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    background: var(--kt-flaeche-leiste);
  }
  .teilkopf {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-1);
    flex: none;
    min-height: var(--kt-kopf);
    padding: 0 var(--kt-abstand-3);
    border-bottom: 1px solid var(--kt-linie);
    background: var(--kt-flaeche-inhalt);
    overflow-x: auto;
  }
  .dok {
    display: inline-flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    min-width: 0;
    min-height: var(--kt-knopf);
    padding: 0 var(--kt-abstand-2);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text);
    font-weight: 600;
  }
  .dok:hover { background: var(--kt-flaeche-hover); }
  .dok > i:first-child { color: var(--kt-art-handschrift); }
  .dok .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .klein { font-size: 0.7em; color: var(--kt-text-gedimmt); }
  .luecke { flex: 1; }
  .zoom, .blatt { min-width: 3.2em; text-align: center; font-size: 0.85rem; color: var(--kt-text-gedimmt); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .blatt b { color: var(--kt-text); }
  .kt-symbolknopf:disabled { opacity: 0.4; }
  .rollen {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: var(--kt-abstand-3);
  }
  .papier {
    position: relative;
    max-width: none;
    margin: 0 auto;
    background: var(--kt-flaeche-inhalt);
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.18);
    cursor: pointer;
  }
  .bild { position: relative; }
  .bild > :global(svg) { display: block; width: 100%; height: auto; }
  /* Lineal: Fläche und Kanten in der Farbe der Markierung, ohne Schein; die Marke nennt die Zeile. */
  .band {
    position: absolute;
    left: 0;
    right: 0;
    background: var(--kt-mark-gelb);
    border-top: 2px solid var(--kt-farbe-gelb);
    border-bottom: 2px solid var(--kt-farbe-gelb);
    pointer-events: none;
    transition: top 0.18s ease, height 0.18s ease;
  }
  .band.leer { visibility: hidden; }
  .marke {
    position: absolute;
    right: 0;
    transform: translateY(-100%);
    padding: 0 var(--kt-abstand-2);
    border-radius: 3px 3px 0 0;
    background: var(--kt-farbe-gelb);
    color: var(--kt-flaeche-inhalt);
    font-size: 0.75rem;
    font-weight: 600;
    white-space: nowrap;
  }
  .hinweis { margin: var(--kt-abstand-4); color: var(--kt-text-gedimmt); }
</style>
