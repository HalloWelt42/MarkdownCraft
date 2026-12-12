<!--
  Darstellung: Farbschema mit Vorschaukacheln (plus System), Dichte, Schrift, Schriftgröße, Textbreite, Sprache.
  Wird im Popover der Seitenleiste und im Tab "Darstellung" der Einstellungen genutzt.
-->
<script lang="ts">
  import { einstellungen, schriftAendern, schriftZuruecksetzen, SCHRIFT_MAX, SCHRIFT_MIN, wirksameSchrift } from '../../kern/einstellungen.svelte';
  import { SCHEMATA, schemaNach, type Farbschema } from '../../themen/schemata';
  import type { Dichte, Schriftart, Textbreite } from '../../themen/darstellung';
  import { T } from '../../texte/huelle';
  import { SPRACH_NAMEN, SPRACHEN, spracheFuer } from '../../sprachen/sprachen';
  import { spracheWaehlen } from '../dienste/sprache';

  const DICHTEN: Dichte[] = ['dicht', 'standard', 'sparsam'];
  const SCHRIFTEN: Schriftart[] = ['sans', 'serif', 'mono'];
  const BREITEN: Textbreite[] = ['schmal', 'normal', 'breit', 'voll'];

  const schrift = $derived(wirksameSchrift());
  const systemHell = $derived(schemaNach(einstellungen.systemHell));
  const systemDunkel = $derived(schemaNach(einstellungen.systemDunkel));

  function farben(s: Farbschema): string {
    const f = s.farben;
    return `--v-leiste:${f['flaeche-leiste']};--v-inhalt:${f['flaeche-inhalt']};--v-text:${f['text']};--v-gedimmt:${f['linie-stark']};--v-akzent:${f['akzent']}`;
  }
</script>

{#snippet vorschau(s: Farbschema)}
  <span class="vorschau" style={farben(s)} aria-hidden="true">
    <span class="v-leiste"><span></span><span></span></span>
    <span class="v-inhalt"><span class="v-titel"></span><span></span><span></span><span class="kurz"></span></span>
  </span>
{/snippet}

<div class="wahl">
  <section>
    <h3>{T.darstellung.farbschema}</h3>
    <div class="kacheln" role="radiogroup" aria-label={T.darstellung.farbschema}>
      <button
        class="kachel"
        class:aktiv={einstellungen.farbschema === 'system'}
        role="radio"
        aria-checked={einstellungen.farbschema === 'system'}
        title={T.darstellung.systemText(systemHell.name, systemDunkel.name)}
        onclick={() => (einstellungen.farbschema = 'system')}
      >
        <span class="geteilt">{@render vorschau(systemHell)}{@render vorschau(systemDunkel)}</span>
        <span class="name">{T.darstellung.system}</span>
      </button>
      {#each SCHEMATA as s (s.id)}
        <button
          class="kachel"
          class:aktiv={einstellungen.farbschema === s.id}
          role="radio"
          aria-checked={einstellungen.farbschema === s.id}
          onclick={() => (einstellungen.farbschema = s.id)}
        >
          {@render vorschau(s)}
          <span class="name">{s.name}</span>
        </button>
      {/each}
    </div>
  </section>

  <section>
    <h3>{T.darstellung.dichte}</h3>
    <div class="kt-segment voll" role="radiogroup" aria-label={T.darstellung.dichte}>
      {#each DICHTEN as d (d)}
        <button class:aktiv={einstellungen.dichte === d} role="radio" aria-checked={einstellungen.dichte === d}
          title={T.darstellung.dichteText[d]} onclick={() => (einstellungen.dichte = d)}>{T.darstellung.dichten[d]}</button>
      {/each}
    </div>
  </section>

  <section>
    <h3>{T.darstellung.schrift}</h3>
    <div class="kt-segment voll" role="radiogroup" aria-label={T.darstellung.schrift}>
      {#each SCHRIFTEN as s (s)}
        <button class="schrift-{s}" class:aktiv={einstellungen.schriftart === s} role="radio" aria-checked={einstellungen.schriftart === s}
          onclick={() => (einstellungen.schriftart = s)}>{T.darstellung.schriften[s]}</button>
      {/each}
    </div>
  </section>

  <section>
    <h3>{T.darstellung.groesse}</h3>
    <div class="groesse">
      <button class="kt-symbolknopf" title={T.darstellung.kleiner} aria-label={T.darstellung.kleiner}
        disabled={schrift <= SCHRIFT_MIN} onclick={() => schriftAendern(-1)}><i class="fa-solid fa-minus"></i></button>
      <span class="wert" aria-live="polite">{schrift} px</span>
      <button class="kt-symbolknopf" title={T.darstellung.groesser} aria-label={T.darstellung.groesser}
        disabled={schrift >= SCHRIFT_MAX} onclick={() => schriftAendern(1)}><i class="fa-solid fa-plus"></i></button>
      <!-- "Standard" ist die Vorgabe des Geräts; danach folgt die Schrift ihr wieder. -->
      <button class="kt-knopf flach" disabled={einstellungen.schriftgroesse === null} onclick={schriftZuruecksetzen}>
        {T.darstellung.zuruecksetzen}
      </button>
    </div>
  </section>

  <section>
    <h3>{T.darstellung.textbreite}</h3>
    <div class="kt-segment voll" role="radiogroup" aria-label={T.darstellung.textbreite}>
      {#each BREITEN as b (b)}
        <button class:aktiv={einstellungen.textbreite === b} role="radio" aria-checked={einstellungen.textbreite === b}
          onclick={() => (einstellungen.textbreite = b)}>{T.darstellung.breiten[b]}</button>
      {/each}
    </div>
  </section>

  <section>
    <h3>{T.darstellung.sprache}</h3>
    <div class="kt-segment voll" role="radiogroup" aria-label={T.darstellung.sprache}>
      <button class:aktiv={einstellungen.sprache === 'system'} role="radio" aria-checked={einstellungen.sprache === 'system'}
        title={T.darstellung.spracheSystemText(SPRACH_NAMEN[spracheFuer('system')])} onclick={() => spracheWaehlen('system')}>{T.darstellung.system}</button>
      {#each SPRACHEN as s (s)}
        <button lang={s} class:aktiv={einstellungen.sprache === s} role="radio" aria-checked={einstellungen.sprache === s}
          onclick={() => spracheWaehlen(s)}>{SPRACH_NAMEN[s]}</button>
      {/each}
    </div>
  </section>
</div>

<style>
  .wahl {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-4);
  }
  h3 {
    margin: 0 0 var(--kt-abstand-2);
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--kt-text-gedimmt);
  }
  .kacheln {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(4.75rem, 1fr));
    gap: var(--kt-abstand-2);
  }
  .kachel {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: var(--kt-abstand-1);
    min-width: 0;
    padding: var(--kt-abstand-1);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text-gedimmt);
    font-size: 0.8rem;
  }
  .kachel:hover, .kachel:focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .kachel.aktiv { background: var(--kt-flaeche-aktiv); color: var(--kt-text); font-weight: 600; }
  .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .geteilt { display: flex; }
  .geteilt > :global(.vorschau) { flex: 1; min-width: 0; }
  .geteilt > :global(.vorschau:first-child) { border-radius: 4px 0 0 4px; }
  .geteilt > :global(.vorschau:last-child) { border-radius: 0 4px 4px 0; }
  .vorschau {
    display: flex;
    height: 2.75rem;
    overflow: hidden;
    border-radius: 4px;
    background: var(--v-inhalt);
  }
  .v-leiste {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    width: 32%;
    padding: 0.35rem 0.25rem;
    background: var(--v-leiste);
  }
  .v-leiste span { height: 0.2rem; border-radius: 1px; background: var(--v-gedimmt); }
  .v-inhalt {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.2rem;
    padding: 0.35rem 0.35rem;
  }
  .v-inhalt span { height: 0.2rem; border-radius: 1px; background: var(--v-gedimmt); }
  .v-inhalt .v-titel { width: 70%; height: 0.3rem; background: var(--v-text); }
  .v-inhalt .kurz { width: 45%; background: var(--v-akzent); }
  /* Bei großer Schrift auf dem Telefon brechen Wahl und Größe in eine zweite Reihe um, statt am Rand zu enden. */
  .voll { display: flex; flex-wrap: wrap; width: 100%; }
  .voll > button { flex: 1; justify-content: center; padding: 0 var(--kt-abstand-2); }
  .schrift-sans { font-family: var(--kt-schrift-ui); }
  .schrift-serif { font-family: 'Merriweather', Georgia, serif; }
  .schrift-mono { font-family: var(--kt-schrift-code); }
  .groesse {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--kt-abstand-1);
  }
  .wert {
    min-width: 3.5rem;
    text-align: center;
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
  .groesse .kt-knopf { margin-left: auto; }
</style>
