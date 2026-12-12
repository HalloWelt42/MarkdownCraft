<!-- Ein/Aus-Schalter: Zustand nur über Fläche, kein Rahmen. -->
<script lang="ts">
  interface Props {
    an: boolean;
    beschriftung: string;
    onwechsel: (an: boolean) => void;
  }

  let { an, beschriftung, onwechsel }: Props = $props();
</script>

<button type="button" class="schalter" class:an role="switch" aria-checked={an} aria-label={beschriftung} onclick={() => onwechsel(!an)}>
  <span class="knauf"></span>
</button>

<style>
  .schalter {
    position: relative;
    flex: none;
    width: 2.25rem;
    height: 1.25rem;
    padding: 0;
    border: 0;
    border-radius: 0.625rem;
    background: var(--kt-flaeche-aktiv);
    transition: background 0.12s;
  }
  /* Unsichtbar größere Tippfläche bei Berührung (44 px), ohne das Aussehen zu ändern. */
  .schalter::before {
    content: '';
    position: absolute;
    inset: calc((1.25rem - max(1.25rem, var(--kt-tippziel))) / 2) calc((2.25rem - max(2.25rem, var(--kt-tippziel))) / 2);
  }
  .schalter:hover, .schalter:focus-visible { background: var(--kt-linie-stark); }
  .schalter.an { background: var(--kt-akzent); }
  .schalter.an:hover, .schalter.an:focus-visible { filter: brightness(1.08); }
  .knauf {
    position: absolute;
    top: 0.1875rem;
    left: 0.1875rem;
    width: 0.875rem;
    height: 0.875rem;
    border-radius: 50%;
    background: var(--kt-flaeche-inhalt);
    transition: transform 0.12s;
  }
  .an .knauf { transform: translateX(1rem); }
</style>
