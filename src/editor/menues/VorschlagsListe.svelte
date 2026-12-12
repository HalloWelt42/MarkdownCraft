<script lang="ts">
  import MenueEintrag from './MenueEintrag.svelte';
  import { T } from '../../texte/editor-menues';
  import type { Listenwahl } from './listenwahl.svelte';
  import type { LinkVorschlag } from './links';

  let { liste, kennung, leerText = T.link.keineSeiten }: { liste: Listenwahl<LinkVorschlag>; kennung: string; leerText?: string } = $props();

  let wurzel: HTMLDivElement | undefined = $state();

  $effect(() => {
    const index = liste.gewaehlt;
    wurzel?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView?.({ block: 'nearest' });
  });

  const ansage = $derived(liste.aktueller ? beschriftung(liste.aktueller) : liste.eintraege.length ? '' : leerText);

  /** Titel links und Ort rechts je Art. */
  function teile(v: LinkVorschlag): { titel: string; ort: string } {
    switch (v.art) {
      case 'adresse':
        return { titel: T.link.setzen(v.href), ort: '' };
      case 'anlegen':
        return { titel: T.link.seiteAnlegen(v.titel), ort: v.text ? T.link.eigenerText(v.text) : '' };
      case 'begriff':
        return { titel: v.name, ort: v.ort };
      case 'abschnitt':
        return { titel: v.abschnitt.text, ort: v.treffer?.titel ?? '' };
      case 'seite':
        return { titel: v.treffer.titel, ort: v.treffer.ort };
    }
  }

  function beschriftung(v: LinkVorschlag): string {
    const { titel, ort } = teile(v);
    if (v.art === 'begriff') return T.link.begriffZiel(`${titel}, ${ort}`);
    if (v.art === 'abschnitt') return `${titel}, ${T.link.abschnitt(ort)}`;
    return ort ? `${titel}, ${ort}` : titel;
  }

  const SYMBOLE: Record<LinkVorschlag['art'], string> = {
    adresse: 'fa-solid fa-link',
    anlegen: 'fa-solid fa-plus',
    begriff: 'fa-solid fa-tag',
    abschnitt: 'fa-solid fa-hashtag',
    seite: 'fa-regular fa-file-lines',
  };

  /** Einzug der Abschnitte nach Ebene, damit die Gliederung erkennbar bleibt. */
  function einzug(v: LinkVorschlag): string | undefined {
    return v.art === 'abschnitt' ? `${Math.max(0, v.abschnitt.ebene - 1) * 0.75}rem` : undefined;
  }
</script>

<div class="liste" role="listbox" tabindex="-1" id={kennung} aria-label={T.link.seiten} bind:this={wurzel}>
  {#if liste.eintraege.length === 0 && !liste.laedt}
    <div class="leer">{leerText}</div>
  {/if}
  {#each liste.eintraege as v, i (i)}
    {@const t = teile(v)}
    <MenueEintrag
      element="div"
      klasse={{ gewaehlt: i === liste.gewaehlt }}
      titel={t.titel}
      zusatz={t.ort}
      rechtsKlasse="ort"
      role="option"
      tabindex={-1}
      id={`${kennung}-${i}`}
      data-index={i}
      aria-selected={i === liste.gewaehlt}
      onmousedown={(e) => e.preventDefault()}
      onmousemove={() => (liste.gewaehlt = i)}
      onclick={() => liste.waehlen(v)}
      onkeydown={() => {}}
    >
      {#snippet vorn()}
        <i class={SYMBOLE[v.art]} aria-hidden="true" style:margin-left={einzug(v)} title={v.art === 'begriff' ? T.link.begriff : undefined}></i>
      {/snippet}
    </MenueEintrag>
  {/each}
  <div class="kt-unsichtbar" aria-live="polite">{ansage}</div>
</div>

<style>
  .liste {
    display: flex;
    flex-direction: column;
  }
  .leer {
    padding: var(--kt-abstand-2) var(--kt-abstand-3);
    font-size: 0.875rem;
    color: var(--kt-text-gedimmt);
  }
  .liste :global(.kt-menue-eintrag) {
    cursor: pointer;
  }
  /* Titel und Ort stehen ganz da: Der Ort rückt bei Platzmangel in eine eigene Zeile und bricht
     auch in langen Pfaden um. */
  .liste :global(.ort) {
    overflow-wrap: anywhere;
  }
</style>
