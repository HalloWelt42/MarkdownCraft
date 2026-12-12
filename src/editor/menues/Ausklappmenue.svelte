<!--
  Knopf mit aufklappendem Menü für Leisten (Blasenmenü, Werkzeugleiste). Das Menü bleibt im Bild,
  schließt bei Esc, Klick daneben und nach einer Wahl; Pfeiltasten wandern durch die Einträge.
  Den Fokus bekommt der erste Eintrag nur, wenn die Tastatur das Menü geöffnet hat: Mit Maus oder Finger bleibt er im
  Text, sonst ginge am Telefon die Bildschirmtastatur zu.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { danebenGetippt, ebeneOeffnen } from './ebene';
  import { beiSichtbaremBereich, platzieren } from './lage';
  import { menueEintraege, menueTaste } from './menuetasten';

  let {
    titel,
    knopf,
    inhalt,
    breit = false,
    klasse = '',
    zurueck,
  }: {
    titel: string;
    knopf: Snippet;
    inhalt: Snippet<[() => void]>;
    /** Knopf mit Text (Blocktyp) statt quadratischem Symbol. */
    breit?: boolean;
    /** Zusätzliche Klasse des Knopfs, etwa `kt-nebenwerkzeug`. */
    klasse?: string;
    /** Wohin der Fokus nach Esc geht; ohne Angabe zurück auf den Knopf. */
    zurueck?: () => void;
  } = $props();

  let offen = $state(false);
  /** Mit der Tastatur geöffnet (Enter, Leertaste, Pfeil runter): dann wandert der Fokus ins Menü. */
  let perTastatur = false;
  let ausloeser: HTMLButtonElement | undefined = $state();
  let menue: HTMLDivElement | undefined = $state();

  function schliessen() {
    offen = false;
  }

  function umschalten(e: MouseEvent) {
    perTastatur = e.detail === 0;
    offen = !offen;
  }

  function wandern(schritt: number) {
    const liste = menueEintraege(menue);
    if (!liste.length) return;
    const i = liste.indexOf(document.activeElement as HTMLElement);
    liste[(i + schritt + liste.length) % liste.length].focus();
  }

  function taste(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      schliessen();
      if (zurueck) zurueck();
      else ausloeser?.focus();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      // Für Raster wie die Farbpalette; in Listen gleichbedeutend mit runter/hoch.
      e.preventDefault();
      wandern(e.key === 'ArrowRight' ? 1 : -1);
    } else if (e.key === 'Tab') {
      schliessen();
    } else {
      menueTaste(e, menue);
    }
  }

  function knopfTaste(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' && !offen) {
      e.preventDefault();
      perTastatur = true;
      offen = true;
    }
  }

  $effect(() => {
    if (!offen || !menue || !ausloeser) return;
    const m = menue;
    const a = ausloeser;
    const lage = () => platzieren(m, a.getBoundingClientRect(), { abstand: 4 });
    lage();
    const ebeneAb = ebeneOeffnen(m);
    if (perTastatur) menueEintraege(m)[0]?.focus({ preventScroll: true });
    const daneben = (e: PointerEvent) => {
      if (danebenGetippt(e, m, a)) schliessen();
    };
    // Esc auch, wenn der Fokus im Text geblieben ist.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || m.contains(document.activeElement)) return;
      e.preventDefault();
      e.stopPropagation();
      schliessen();
    };
    // Die Listener hängen hieran; das Aufräumen des Effekts bricht ab.
    const angemeldet = new AbortController();
    const { signal } = angemeldet;
    document.addEventListener('pointerdown', daneben, { capture: true, signal });
    document.addEventListener('keydown', esc, { capture: true, signal });
    window.addEventListener('resize', lage, { signal });
    window.addEventListener('scroll', lage, { capture: true, signal });
    // Geht die Bildschirmtastatur auf oder zu, bleibt das Menü im sichtbaren Teil.
    const sichtAb = beiSichtbaremBereich(lage);
    return () => {
      angemeldet.abort();
      ebeneAb();
      sichtAb();
    };
  });
</script>

<button
  type="button"
  class={[breit ? 'kt-knopf flach breit' : 'kt-symbolknopf', klasse]}
  class:aktiv={offen}
  title={titel}
  aria-label={titel}
  aria-haspopup="menu"
  aria-expanded={offen}
  bind:this={ausloeser}
  onmousedown={(e) => e.preventDefault()}
  onclick={umschalten}
  onkeydown={knopfTaste}
>
  {@render knopf()}
</button>
{#if offen}
  <div class="kt-schwebend kt-menue ausklapp" role="menu" tabindex="-1" aria-label={titel} bind:this={menue} onkeydown={taste}>
    {@render inhalt(schliessen)}
  </div>
{/if}

<style>
  .breit {
    gap: var(--kt-abstand-1);
    padding: 0 var(--kt-abstand-2);
    font-weight: 500;
    color: var(--kt-text-leiste);
  }
  .breit.aktiv {
    background: var(--kt-flaeche-aktiv);
  }
  .ausklapp {
    position: fixed;
    z-index: 60;
    overflow-y: auto;
  }
</style>
