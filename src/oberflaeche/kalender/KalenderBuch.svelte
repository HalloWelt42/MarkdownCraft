<!--
  Umschlag eines Notizkalenders (Entwurf Kalender 01, "So steht er in der Übersicht"): ein A5-Buch in der
  Farbe des Kalenders mit Gummiband, darauf "Kalender", das Jahr und der Zeitraum. Die Schrift wächst mit der Breite.
-->
<script lang="ts">
  import { jahrName, type KalenderAngaben } from '../../kalender/angaben';
  import { T } from '../../texte/huelle';
  import { farbWert } from '../../uebersicht/umschlag';

  interface Props {
    angaben: Pick<KalenderAngaben, 'jahr' | 'beginn' | 'umschlag'>;
  }

  let { angaben }: Props = $props();
</script>

<div class="buch" style:--c={farbWert(angaben.umschlag)} aria-hidden="true">
  <span class="gummi"></span>
  <small>{T.kalender.name}</small>
  <b>{jahrName(angaben)}</b>
  <small>{T.kalender.neu.beginne[angaben.beginn]}</small>
</div>

<style>
  .buch {
    position: relative; width: 100%; aspect-ratio: 148 / 210; border-radius: 3px 8px 8px 3px; background: var(--c); color: #f3ead2;
    box-shadow: inset 10px 0 0 rgba(0, 0, 0, 0.25), 0 2px 5px rgba(0, 0, 0, 0.18);
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; container-type: inline-size;
    transition: transform 0.12s;
  }
  b { font-size: 16cqi; font-weight: 600; letter-spacing: 0.04em; line-height: 1.1; }
  small { font-size: max(0.66rem, 6.5cqi); opacity: 0.85; letter-spacing: 0.08em; text-transform: uppercase; text-align: center; padding: 0 16% 0 11%; }
  .gummi { position: absolute; right: 9%; top: 0; bottom: 0; width: 5%; background: rgba(0, 0, 0, 0.35); }
</style>
