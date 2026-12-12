<!--
  Griff links am Block: Plus fügt darunter ein, der Griff zieht den Block oder öffnet das Blockmenü.
  Mit dem Finger öffnet auch langes Drücken das Blockmenü, weiterziehen ohne loszulassen verschiebt den Block;
  dann stehen beide Knöpfe übereinander.
  Ohne `plus` (Telefon) steht nur der Griff da; Einfügen geht dort über "/" oder die Leiste unten.
-->
<script lang="ts">
  import { T } from '../../texte/editor-menues';
  import { langdruckAnbinden, type LangdruckZiehen } from '../langdruck';

  let { plus, menue, ziehen }: { plus: (() => void) | null; menue: (anker: HTMLElement) => void; ziehen: LangdruckZiehen } = $props();

  let griff: HTMLButtonElement | undefined = $state();

  $effect(() => {
    const el = griff;
    if (el) return langdruckAnbinden(el, () => menue(el), { ziehen });
  });
</script>

<div class="griff">
  {#if plus}
    <button
      type="button"
      class="kt-symbolknopf"
      title={T.griff.plus}
      aria-label={T.griff.plus}
      draggable="false"
      onmousedown={(e) => e.preventDefault()}
      onclick={plus}
    >
      <i class="fa-solid fa-plus" aria-hidden="true"></i>
    </button>
  {/if}
  <button
    type="button"
    class="kt-symbolknopf ziehen"
    title={T.griff.ziehen}
    aria-label={T.griff.menue}
    aria-haspopup="menu"
    bind:this={griff}
    onclick={() => griff && menue(griff)}
  >
    <i class="fa-solid fa-grip-vertical" aria-hidden="true"></i>
  </button>
</div>

<style>
  .griff {
    display: flex;
    align-items: center;
    gap: 1px;
    height: var(--kt-griff-zeile, var(--kt-knopf));
    padding-right: var(--kt-abstand-1);
  }
  .kt-symbolknopf {
    width: calc(var(--kt-knopf) * 0.8);
    height: calc(var(--kt-knopf) * 0.85);
    font-size: 0.8rem;
    color: var(--kt-platzhalter);
  }
  .ziehen {
    cursor: grab;
  }
  .ziehen:active {
    cursor: grabbing;
  }
  /* Finger: Tippziele 44 px (basis.css), übereinander in der Rinne links vom Text. */
  @media (pointer: coarse) {
    .griff {
      flex-direction: column;
      align-items: flex-end;
      height: auto;
      padding-right: 0;
    }
    .kt-symbolknopf {
      -webkit-touch-callout: none;
      user-select: none;
      -webkit-user-select: none;
    }
  }
</style>
