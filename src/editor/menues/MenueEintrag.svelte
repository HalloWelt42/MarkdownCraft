<!--
  Ein Eintrag eines Menüs oder einer Liste: Symbol vorn, Titel, auf Wunsch Text darunter (Beschreibung, Ort,
  Ausschnitt) und ein Zusatz rechts (Haken, Kürzel, Zahl, Ort).
  Jeder Menüeintrag aus Svelte entsteht hier (Editor und Oberfläche; er liegt im Editor, weil die Oberfläche auf dem
  Editor aufbaut und nicht umgekehrt), die DOM-Menüs der Blöcke bauen dieselbe Form (`menueEintragElement` in
  editor/erweiterungen/bloecke/gemeinsam/schwebend.ts); die Regel steht an einer Stelle (themen/basis.css,
  `.kt-menue-eintrag`): Wird es bei großer Schrift eng, bricht der Titel um und der Zusatz rückt rechtsbündig in eine
  eigene Zeile, ein Vorschaubild steht frei über dem Text; abgeschnitten wird nichts.
  Weitere Angaben (Rolle, aria-*, onclick, disabled, id, data-*) gehen unverändert an das Element.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { ClassValue, HTMLAttributes } from 'svelte/elements';

  interface Props extends Omit<HTMLAttributes<HTMLElement>, 'class' | 'title'> {
    /** Titel; fehlt er, trägt das Zeichen vorn die Beschriftung (etwa eine Plakette). */
    titel?: string;
    /** Klassen des Symbols vorn (Font Awesome). */
    symbol?: string;
    /** Eigenes Zeichen vorn (etwa ein Emoji einer Seite), vor dem Symbol. */
    vorn?: Snippet;
    /** Vorschaubild vorn; wird die Spalte daneben zu schmal, steht es frei über dem Text (themen/basis.css). */
    bild?: Snippet;
    /** Text unter dem Titel (Beschreibung, Ort, Ausschnitt); steht in `.kt-menue-unter`. */
    unter?: Snippet;
    /** Zusatz rechts als Text (Zahl, Ort); steht in `.rechts`. */
    zusatz?: string | number;
    /** Zusatz rechts mit eigenem Inhalt (Kürzel, Schalter); steht in `.rechts`, geht `zusatz` vor. */
    rechts?: Snippet;
    /** Weitere Klasse des Zusatzes. */
    rechtsKlasse?: string;
    /** Haken ganz rechts in der Spalte der Symbole (Wahl oder Schalter an). */
    haken?: boolean;
    /** Weitere Klassen des Eintrags, etwa `{ aktiv, gefahr }`. */
    klasse?: ClassValue;
    /** Hinweis beim Überfahren. */
    hinweis?: string;
    /** Knopf (Vorgabe) oder Zeile einer Liste mit eigener Bedienung. */
    element?: 'button' | 'div';
    disabled?: boolean;
  }

  let { titel, symbol, vorn, bild, unter, zusatz, rechts, rechtsKlasse, haken = false, klasse, hinweis, element = 'button', disabled, ...rest }: Props = $props();
</script>

<svelte:element
  this={element}
  class={['kt-menue-eintrag', bild && 'kt-menue-mit-bild', klasse]}
  title={hinweis}
  type={element === 'button' ? 'button' : undefined}
  disabled={element === 'button' ? disabled : undefined}
  {...rest}
>
  {#if bild}<span class="kt-menue-bild">{@render bild()}</span>{/if}
  {#if vorn}{@render vorn()}{/if}
  {#if symbol}<i class={symbol} aria-hidden="true"></i>{/if}
  {#if titel != null && unter}
    <span class="kt-menue-text"><span class="kt-menue-titel">{titel}</span><span class="kt-menue-unter">{@render unter()}</span></span>
  {:else if titel != null}
    <span class="kt-menue-titel">{titel}</span>
  {/if}
  {#if rechts}
    <span class={['rechts', rechtsKlasse]}>{@render rechts()}</span>
  {:else if zusatz != null && zusatz !== ''}
    <span class={['rechts', rechtsKlasse]}>{zusatz}</span>
  {/if}
  {#if haken}<i class="fa-solid fa-check rechts" aria-hidden="true"></i>{/if}
</svelte:element>
