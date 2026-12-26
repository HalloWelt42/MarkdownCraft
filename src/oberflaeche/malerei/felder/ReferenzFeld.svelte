<!-- Referenzbild neben der Leinwand; es liegt als `referenz.jpg` im Ordner des Bilds. -->
<script lang="ts">
  import { hexAus } from '../../../malerei/farbe/umrechnen';
  import { M } from '../../../texte/malerei';
  import { melden } from '../../zustand/meldungen.svelte';
  import { REFERENZ_DATEI, type Studio } from '../studio.svelte';

  let { studio }: { studio: Studio } = $props();
  let c = $state<HTMLCanvasElement>();
  let wahl = $state<HTMLInputElement>();
  let da = $state(false);

  $effect(() => {
    void studio.referenzStand;
    void studio.beilageLesen(REFERENZ_DATEI).then((d) => d && zeigen(new Blob([d as BlobPart])));
  });
  async function zeigen(datei: Blob): Promise<void> {
    const bild = await createImageBitmap(datei).catch(() => null);
    if (!bild || !c) return;
    c.width = bild.width;
    c.height = bild.height;
    c.getContext('2d', { willReadFrequently: true })?.drawImage(bild, 0, 0);
    bild.close();
    da = true;
  }
  async function gewaehlt(datei: File | undefined): Promise<void> {
    if (datei && !(await studio.referenzSetzen(datei))) melden(M.referenz.nichtLesbar, 'fehler');
  }
  function aufnehmen(e: PointerEvent): void {
    if (!c || (e.type === 'pointermove' && !e.buttons)) return;
    const r = c.getBoundingClientRect();
    const [x, y] = [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height];
    if (x < 0 || y < 0 || x >= c.width || y >= c.height) return;
    const p = c.getContext('2d', { willReadFrequently: true })?.getImageData(Math.floor(x), Math.floor(y), 1, 1).data;
    if (p) studio.farbeSetzen(hexAus({ r: p[0] / 255, g: p[1] / 255, b: p[2] / 255 }));
  }
</script>

<div class="mal-inhalt">
  <canvas bind:this={c} class:da onpointerdown={aufnehmen} onpointermove={aufnehmen} aria-label={M.felder.referenz}></canvas>
  {#if !da}<p class="mal-hinweis">{M.referenz.leer}</p>{/if}
  <button type="button" class="kt-knopf" onclick={() => wahl?.click()}><i class="fa-regular fa-image" aria-hidden="true"></i>{M.referenz.waehlen}</button>
  <input bind:this={wahl} type="file" accept="image/*" hidden onchange={(e) => { void gewaehlt(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
</div>

<style>
  canvas { display: none; width: 100%; height: auto; border-radius: 4px; touch-action: none; cursor: crosshair; }
  canvas.da { display: block; }
</style>
