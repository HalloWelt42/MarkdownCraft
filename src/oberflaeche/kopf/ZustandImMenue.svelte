<!--
  Netz und Speicherzustand als Einträge des Seitenmenüs, wenn der Kopf eng ist: dieselben Angaben und Tasten
  wie im Kopf (Netzhinweis, Speicherzustand), mit Text. Ein Eintrag mit Erklärung zeigt sie beim Tippen als Meldung,
  wie das Symbol im Kopf; Tasten wie "Speichern", "Anmelden" oder "Lösen" stehen als eigene Einträge darunter.
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import { T } from '../../texte/huelle';
  import { dialogOeffnen } from '../zustand/dialoge.svelte';
  import { melden } from '../zustand/meldungen.svelte';
  import * as aktion from '../dienste/aktionen';
  import { anmelden, neueVersionLaden } from '../dienste/ohne-netz.svelte';
  import { aktuelleNetzLage, aktuelleSpeicherAnzeige } from './kopfzustand.svelte';

  /** `tun` schließt das Menü und führt die Handlung aus. */
  let { tun }: { tun: (handlung: () => unknown) => void } = $props();

  const lage = $derived(aktuelleNetzLage());
  const anzeige = $derived(aktuelleSpeicherAnzeige());
</script>

{#snippet punktOrt()}<span class="punkt-ort" aria-hidden="true"><span class="punkt"></span></span>{/snippet}

{#snippet zeichen(symbol: string)}
  {#if symbol}<i class={symbol} aria-hidden="true"></i>{:else}{@render punktOrt()}{/if}
{/snippet}

{#snippet stand(symbol: string, text: string, erklaerung: string | undefined, art: 'ruhig' | 'merklich' | 'deutlich' = 'ruhig')}
  {#if erklaerung && erklaerung !== text}
    <MenueEintrag klasse={['stand', art, { gefahr: art === 'deutlich' }]} symbol={symbol || undefined} vorn={symbol ? undefined : punktOrt} titel={text} hinweis={erklaerung}
      role="menuitem" onclick={() => tun(() => melden(erklaerung, art === 'deutlich' ? 'fehler' : 'info'))} />
  {:else}
    <!-- Ohne Erklärung nur ein Stand, kein Eintrag: die Pfeiltasten gehen darüber hinweg. -->
    <div class="zeile stand {art}">{@render zeichen(symbol)}{text}</div>
  {/if}
{/snippet}

{#if lage.ohneNetz}
  {@render stand('fa-solid fa-plug-circle-xmark', T.netz.ohneNetz, T.netz.ohneNetzTitel)}
{:else if lage.anmeldung}
  <MenueEintrag symbol="fa-solid fa-right-to-bracket" titel={T.netz.anmelden} hinweis={T.netz.anmeldenTitel} role="menuitem" onclick={() => tun(anmelden)} />
{/if}
{#if (lage.umbauten ?? 0) > 0}
  {@const klaeren = (lage.klaeren ?? 0) > 0}
  <MenueEintrag klasse={{ merklich: klaeren }} symbol={klaeren ? 'fa-solid fa-circle-question' : 'fa-regular fa-clock'}
    titel={klaeren ? T.umbau.klaeren(lage.klaeren ?? 0) : T.umbau.vorgemerkt(lage.umbauten ?? 0)}
    hinweis={klaeren ? T.umbau.klaerenTitel : T.umbau.vorgemerktTitel} role="menuitem" onclick={() => tun(() => dialogOeffnen({ art: 'umbauten' }))} />
{/if}
{#if lage.neueVersion}
  <MenueEintrag symbol="fa-solid fa-rotate" titel={T.netz.neueVersion} hinweis={T.netz.neueVersionTitel} role="menuitem" onclick={() => tun(neueVersionLaden)} />
{/if}
{#if anzeige}
  {#if anzeige.art === 'gespeichert'}
    <!-- Vor der ersten Sicherung hat der Kopf keinen Text, nur die Erklärung; hier reicht kurz "Noch ohne Ort". -->
    {@render stand('fa-solid fa-check', anzeige.text || T.einzel.nochOhneOrt, anzeige.titel)}
  {:else if anzeige.art === 'speichert'}
    {@render stand('fa-solid fa-arrows-rotate', anzeige.text, undefined)}
  {:else if anzeige.art === 'wartet'}
    {@render stand('fa-solid fa-cloud-arrow-up', anzeige.text, anzeige.titel)}
  {:else if anzeige.art === 'gleich'}
    {@render stand('', anzeige.titel, undefined)}
  {:else if anzeige.art === 'nicht'}
    {@render stand('', anzeige.text, anzeige.ursache, 'merklich')}
    {#if anzeige.speichern}
      <MenueEintrag symbol="fa-regular fa-floppy-disk" titel={T.speichern.jetzt} role="menuitem" onclick={() => tun(aktion.jetztSpeichern)} />
    {/if}
  {:else if anzeige.art === 'fehler'}
    {@render stand('fa-solid fa-triangle-exclamation', anzeige.text, anzeige.ursache, 'deutlich')}
    <MenueEintrag klasse="gefahr" symbol="fa-solid fa-rotate-right" titel={T.kopf.erneut} role="menuitem" onclick={() => tun(aktion.jetztSpeichern)} />
  {:else if anzeige.art === 'konflikt'}
    {@render stand('fa-solid fa-code-compare', anzeige.text, undefined, 'deutlich')}
    <MenueEintrag klasse="gefahr" symbol="fa-solid fa-code-compare" titel={T.kopf.loesen} role="menuitem" onclick={() => tun(() => dialogOeffnen({ art: 'konflikt' }))} />
  {/if}
{/if}

<style>
  /* Stand ohne Handlung: steht wie ein Eintrag, ist aber keiner (Maße wie .kt-menue-eintrag). */
  .zeile {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-3);
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: 0 var(--kt-abstand-3);
    font-size: 0.875rem;
  }
  .zeile > i { width: 1rem; text-align: center; color: var(--kt-symbol); flex: none; }
  /* Die Einträge baut MenueEintrag (eigene Komponente), daher global für .kt-menue-eintrag. */
  .stand.ruhig, :global(.kt-menue-eintrag.stand.ruhig) { color: var(--kt-text-gedimmt); }
  .stand.merklich, :global(.kt-menue-eintrag.stand.merklich) { color: var(--kt-text-leiste); font-weight: 500; }
  .stand.deutlich, :global(.kt-menue-eintrag.stand.deutlich) { font-weight: 600; }
  .punkt-ort { display: inline-flex; justify-content: center; width: 1rem; flex: none; }
  .punkt { width: 0.45rem; height: 0.45rem; border-radius: 50%; background: var(--kt-platzhalter); }
  .merklich .punkt, :global(.merklich) .punkt { background: var(--kt-akzent); }
  :global(.kt-menue-eintrag.merklich) { font-weight: 500; }
</style>
