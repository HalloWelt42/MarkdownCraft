<!--
  Lampe mit Zustand in Worten im Kopf einer Karte der Einstellungen (Anbindungen, Cloud, Zugang für andere
  Programme) und im Prüfbefund einer Adresse unter "Erweitert" der Cloud: Grün bereit, Gelb erreichbar, aber nicht
  bereit, Rot nicht erreichbar, Grau nicht eingerichtet. Die Farbe wiederholt nur, was der Text sagt; die Lampe selbst
  trägt ihn als Tooltip und als Namen eines Bilds.
-->
<script lang="ts">
  import type { AnbindungLampe } from '../../kern/anbindungen.svelte';

  let { farbe, text }: { farbe: AnbindungLampe; text: string } = $props();
</script>

<span class="zustand">
  <span class="lampe {farbe}" role="img" aria-label={text} title={text}></span>
  <span>{text}</span>
</span>

<style>
  .zustand { display: inline-flex; align-items: center; gap: var(--kt-abstand-2); font-size: 0.85rem; }
  .lampe {
    display: inline-block;
    flex: none;
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: var(--kt-linie-stark);
  }
  .lampe.gruen { background: var(--kt-erfolg); }
  .lampe.gelb { background: var(--kt-warnung); }
  .lampe.rot { background: var(--kt-gefahr); }
</style>
