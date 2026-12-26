<!-- Text und Schrift des gewählten Texts. Eigene Schriftdateien liegen beim Bild und gelten nur dort. -->
<script lang="ts">
  import { tastatur } from '../../../kern/tastaturart';
  import { onMount } from 'svelte';
  import { BUENDIG } from '../../../malerei/konstruktion/modell';
  import { APP_SCHRIFT_KENNUNGEN, APP_SCHRIFTEN, familie } from '../../../malerei/konstruktion/schrift';
  import { zahl } from '../../../sprachen/format';
  import { M } from '../../../texte/malerei';
  import { melden } from '../../zustand/meldungen.svelte';
  import Masse from '../Masse.svelte';
  import { SCHRIFT_ENDUNGEN } from '../mittel';
  import Regler from '../Regler.svelte';
  import type { Studio } from '../studio.svelte';

  let { studio }: { studio: Studio } = $props();
  const T = M.schrift;
  const k = $derived(studio.konstruktion);
  const o = $derived(k.text);
  const schriften = $derived([...APP_SCHRIFT_KENNUNGEN.map((id) => ({ id: id as string, name: APP_SCHRIFTEN[id] as string, eigen: false })), ...studio.bild.schriften.map((s) => ({ id: s.id, name: s.name, eigen: true }))]);
  const benutzt = $derived(new Set(studio.bild.ebenen.flatMap((e) => (e.zeichnung ? JSON.stringify(e.zeichnung).match(/"schrift":"[^"]+"/g) ?? [] : []))));
  let wahl = $state<HTMLInputElement>();
  const BUENDIG_SYMBOL = { links: 'fa-align-left', mitte: 'fa-align-center', rechts: 'fa-align-right' } as const;

  onMount(() => {
    const vorher = o;
    // Was vor dem Laden gemessen wurde, bekommt danach seine richtige Breite.
    void studio.mittel.appSchriften().then(() => { if (o && o.id === vorher?.id) k.textAendern({}, true); });
  });

  /** Frisch gesetzter Text ist gleich zum Überschreiben gewählt. */
  function anfangen(e: HTMLTextAreaElement): void {
    if (e.value !== M.konstruktion.textNeu) return;
    e.focus();
    e.select();
  }
  function fertig(): void {
    if (o && !o.inhalt.trim()) k.loeschen();
    else studio.angabenFertig();
  }
  async function laden(datei: File | undefined): Promise<void> {
    if (datei && !(await k.schriftDazu(datei))) melden(T.unlesbar, 'fehler');
  }
</script>

{#snippet taste(symbol: string, titel: string, an: boolean, tun: () => void)}
  <button type="button" class="mal-taste" class:an title={titel} aria-label={titel} aria-pressed={an} onclick={tun}><i class="fa-solid {symbol}" aria-hidden="true"></i></button>
{/snippet}

<div class="mal-inhalt">
  {#if o}
    {#key o.id}
      <textarea use:tastatur={'fliesstext'} class="mal-eingabe" rows="3" aria-label={T.inhalt} value={o.inhalt} use:anfangen oninput={(e) => k.textAendern({ inhalt: e.currentTarget.value }, true)} onblur={fertig}></textarea>
    {/key}
    <div class="mal-reihe-tasten">
      {@render taste('fa-bold', T.fett, o.fett, () => k.textAendern({ fett: !o.fett }))}
      {@render taste('fa-italic', T.kursiv, o.kursiv, () => k.textAendern({ kursiv: !o.kursiv }))}
      {#each BUENDIG as b (b)}{@render taste(BUENDIG_SYMBOL[b], T.buendig[b], o.buendig === b, () => k.textAendern({ buendig: b }))}{/each}
      <button type="button" class="kt-knopf farbe" title={M.konstruktion.farbeNehmen} onclick={() => k.aussehen({ fuellung: studio.wahl.farbe })}><span style:--farbe={studio.wahl.farbe}></span>{M.uebernehmen}</button>
    </div>
    <div class="masse"><Masse {studio} /></div>
    <Regler beschriftung={T.zeile} wert={o.zeile} min={0.7} max={2.5} schritt={0.05} anzeige={zahl(o.zeile, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} onwert={(zeile) => k.textAendern({ zeile }, true)} onfertig={() => studio.angabenFertig()} />
  {:else}
    <p class="mal-hinweis">{T.keinText}</p>
  {/if}
  <h3 class="mal-abschnitt">{T.art}</h3>
  <div class="arten" role="group" aria-label={T.art}>
    {#each schriften as s (s.id)}
      <div class="art">
        <button type="button" class:an={(o?.schrift ?? k.wahl.schrift) === s.id} aria-pressed={(o?.schrift ?? k.wahl.schrift) === s.id} style:font-family={`"${familie(s.id)}"`} onclick={() => (o ? k.textAendern({ schrift: s.id }) : (k.wahl.schrift = s.id))}>{s.name}</button>
        {#if s.eigen && !benutzt.has(`"schrift":"${s.id}"`)}<button type="button" class="mal-taste" title={T.weg} aria-label="{T.weg}: {s.name}" onclick={() => k.schriftWeg(s.id)}><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>{/if}
      </div>
    {/each}
  </div>
  <button type="button" class="kt-knopf" onclick={() => wahl?.click()}><i class="fa-solid fa-folder-open" aria-hidden="true"></i>{T.laden}</button>
  <input bind:this={wahl} type="file" accept={SCHRIFT_ENDUNGEN.map((e) => `.${e}`).join(',')} hidden onchange={(e) => { void laden(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
</div>

<style>
  textarea { padding: 6px 8px; resize: vertical; line-height: 1.35; }
  .farbe { margin-left: auto; }
  .farbe span { width: 14px; height: 14px; border-radius: 50%; background: var(--farbe); border: 1px solid color-mix(in srgb, var(--kt-text) 20%, transparent); }
  .masse { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 9.5rem), 1fr)); gap: 4px; }
  .arten { display: flex; flex-direction: column; gap: 2px; max-height: 15rem; overflow-y: auto; }
  .art { display: flex; gap: 2px; align-items: center; }
  .art > button:first-child { flex: 1 1 0; min-width: 0; min-height: max(30px, var(--kt-tippziel)); padding: 0 8px; border: 0; border-radius: 5px; background: transparent; color: var(--kt-text); font-size: 1rem; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .art > button:first-child:hover, .art > button:first-child:focus-visible { background: var(--kt-flaeche-hover); }
  .art > button.an:first-child { background: var(--kt-akzent-flaeche); color: var(--kt-akzent); }
  .kt-knopf { justify-content: center; }
</style>
