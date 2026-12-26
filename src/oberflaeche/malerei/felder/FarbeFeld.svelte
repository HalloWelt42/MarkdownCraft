<!-- Farbe: Ring mit Quadrat, Hexwert, Paletten, Regler, Harmonien und Abstufungen. -->
<script lang="ts">
  import { tastatur } from '../../../kern/tastaturart';
  import { abstufungen, harmonie, HARMONIE_NAMEN, type Harmonie } from '../../../malerei/farbe/harmonien';
  import { farbenAusBild, istEingebaut, neuePalette, PALETTE_HOECHSTENS, paletteFinden, PALETTEN, type Palette } from '../../../malerei/farbe/paletten';
  import { hexAus, hexNormal, hsvZuRgb, rgbVon, rgbZuHsv, type Hsv } from '../../../malerei/farbe/umrechnen';
  import { eigenesWeg } from '../../../malerei/wahl';
  import { M } from '../../../texte/malerei';
  import { melden } from '../../zustand/meldungen.svelte';
  import Farbtaste from '../Farbtaste.svelte';
  import Liste from '../Liste.svelte';
  import { palettenName, prozent } from '../namen';
  import Namensfeld from '../Namensfeld.svelte';
  import Regler from '../Regler.svelte';
  import type { Studio } from '../studio.svelte';
  import { wegMelden } from '../weg';

  let { studio }: { studio: Studio } = $props();
  const REITER = ['paletten', 'regler', 'harmonien'] as const;
  let reiter = $state<(typeof REITER)[number]>('paletten');
  let art = $state<Harmonie>('komplementaer');
  let benennt = $state(false);
  let bearbeitet = $state(false);
  let fotowahl = $state<HTMLInputElement>();

  // Grau und Schwarz haben keinen Farbton; der zuletzt gewählte bleibt, sonst spränge der Ring auf Rot.
  let hsv = $state.raw<Hsv>({ h: 0, s: 0, v: 0 });
  $effect.pre(() => {
    const hex = studio.wahl.farbe;
    if (hexAus(hsvZuRgb(hsv)) === hex) return;
    const neu = rgbZuHsv(rgbVon(hex));
    hsv = { h: neu.s && neu.v ? neu.h : hsv.h, s: neu.v ? neu.s : hsv.s, v: neu.v };
  });
  function setzen(teil: Partial<Hsv>): void {
    hsv = { ...hsv, ...teil };
    studio.farbeSetzen(hexAus(hsvZuRgb(hsv)));
  }
  const rgb = $derived(rgbVon(studio.wahl.farbe));

  /** Zieht mit dem Zeiger; `lesen` bekommt den Ort als Anteil der Fläche. */
  function ziehen(e: PointerEvent, lesen: (x: number, y: number) => void): void {
    const el = e.currentTarget as HTMLElement;
    e.preventDefault();
    e.stopPropagation();
    el.setPointerCapture(e.pointerId);
    const bewegt = (z: PointerEvent): void => {
      const r = el.getBoundingClientRect();
      lesen((z.clientX - r.left) / r.width, (z.clientY - r.top) / r.height);
    };
    bewegt(e);
    el.onpointermove = bewegt;
    el.onpointerup = el.onpointercancel = () => (el.onpointermove = null);
  }
  const ring = (x: number, y: number): void => setzen({ h: ((Math.atan2(y - 0.5, x - 0.5) * 180) / Math.PI + 450) % 360 });
  const quadrat = (x: number, y: number): void => setzen({ s: Math.min(1, Math.max(0, x)), v: 1 - Math.min(1, Math.max(0, y)) });
  function pfeile(e: KeyboardEvent, teil: (dx: number, dy: number) => Partial<Hsv>): void {
    const [dx, dy] = [e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0];
    if (!dx && !dy) return;
    e.preventDefault();
    e.stopPropagation();
    setzen(teil(dx, dy));
  }
  const grenze = (w: number): number => Math.min(1, Math.max(0, w));

  const palette = $derived(paletteFinden(studio.wahl.palette, studio.wahl.eigenePaletten) ?? PALETTEN[0]);
  const alle = $derived([...studio.wahl.eigenePaletten, ...PALETTEN]);
  const eigene = $derived(!istEingebaut(palette.id));

  function paletteDazu(p: Palette): void {
    studio.wahl.eigenePaletten = [p, ...studio.wahl.eigenePaletten];
    studio.wahl.palette = p.id;
  }
  function farben(neu: string[]): void {
    const i = studio.wahl.eigenePaletten.findIndex((p) => p.id === palette.id);
    if (i >= 0) studio.wahl.eigenePaletten[i].farben = neu;
  }
  function farbeDazu(): void {
    if (!eigene) paletteDazu(neuePalette(palettenName(palette), palette.farben));
    if (palette.farben.length >= PALETTE_HOECHSTENS) melden(M.farbe.voll(PALETTE_HOECHSTENS), 'info');
    else if (!palette.farben.includes(studio.wahl.farbe)) farben([...palette.farben, studio.wahl.farbe]);
  }
  function duplizieren(): void {
    paletteDazu(neuePalette(M.ebenen.kopie(palettenName(palette)), palette.farben));
  }
  function entfernen(): void {
    const { id } = palette, name = palettenName(palette);
    const zurueck = eigenesWeg(studio.wahl, 'eigenePaletten', id);
    studio.wahl.palette = PALETTEN[0].id;
    wegMelden(name, false, () => { zurueck(); studio.wahl.palette = id; });
    bearbeitet = false;
  }
  function ausPixeln(c: HTMLCanvasElement, name: string): void {
    const daten = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data;
    const gefunden = daten ? farbenAusBild(daten) : [];
    if (gefunden.length) paletteDazu(neuePalette(name, gefunden));
  }
  function ausBild(): void {
    const c = document.createElement('canvas');
    c.width = c.height = 200;
    studio.kleinZeichnen(c);
    ausPixeln(c, M.farbe.ausBildName);
  }
  async function ausFoto(datei: File | undefined): Promise<void> {
    if (!datei) return;
    try {
      const bild = await createImageBitmap(datei);
      const c = document.createElement('canvas');
      const k = 240 / Math.max(bild.width, bild.height);
      c.width = Math.max(1, Math.round(bild.width * k));
      c.height = Math.max(1, Math.round(bild.height * k));
      c.getContext('2d')?.drawImage(bild, 0, 0, c.width, c.height);
      bild.close();
      ausPixeln(c, datei.name.replace(/\.[^.]+$/, '') || M.farbe.ausBildName);
    } catch {
      melden(M.referenz.nichtLesbar, 'fehler');
    }
  }
</script>

<div class="mal-inhalt">
  <div class="rad">
    <div class="ring" role="slider" tabindex="0" aria-label={M.farbe.ring} aria-valuemin="0" aria-valuemax="360" aria-valuenow={Math.round(hsv.h)}
      onpointerdown={(e) => ziehen(e, ring)} onkeydown={(e) => pfeile(e, (dx, dy) => ({ h: (hsv.h + (dx + dy) * 3 + 360) % 360 }))}>
      <span class="zeiger" style:transform="rotate({hsv.h}deg) translateY(-50%) translateY(11px)" style:--farbe={hexAus(hsvZuRgb({ h: hsv.h, s: 1, v: 1 }))}></span>
    </div>
    <div class="quadrat" style:--ton={hexAus(hsvZuRgb({ h: hsv.h, s: 1, v: 1 }))} role="slider" tabindex="0" aria-label={M.farbe.quadrat} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(hsv.s * 100)}
      aria-valuetext="{prozent(hsv.s)}, {prozent(hsv.v)}" onpointerdown={(e) => ziehen(e, quadrat)} onkeydown={(e) => pfeile(e, (dx, dy) => ({ s: grenze(hsv.s + dx * 0.02), v: grenze(hsv.v + dy * 0.02) }))}>
      <span class="punkt" style:left="{hsv.s * 100}%" style:top="{(1 - hsv.v) * 100}%" style:--farbe={studio.wahl.farbe}></span>
    </div>
  </div>
  <div class="mal-zeile">
    <span class="zwei" style:--a={studio.wahl.farbe} style:--b={studio.wahl.zweitfarbe}><span></span></span>
    <button type="button" class="mal-taste" title={M.bausteine.farbtausch} aria-label={M.bausteine.farbtausch} onclick={() => studio.farbenTauschen()}><i class="fa-solid fa-right-left" aria-hidden="true"></i></button>
    <input use:tastatur={'kennung'} class="mal-eingabe fuellt" type="text" maxlength="7" autocomplete="off" aria-label={M.farbe.hex} value={studio.wahl.farbe}
      onchange={(e) => { const hex = hexNormal(e.currentTarget.value); if (hex) studio.farbeSetzen(hex); e.currentTarget.value = studio.wahl.farbe; }} />
  </div>
  <div class="mal-wahl" role="tablist">
    {#each REITER as r (r)}<button type="button" role="tab" aria-selected={reiter === r} class:an={reiter === r} onclick={() => (reiter = r)}>{M.farbe.reiter[r]}</button>{/each}
  </div>

  {#if reiter === 'paletten'}
    {#if benennt}
      <Namensfeld wert={palettenName(palette)} onfertig={(name) => { benennt = false; const i = studio.wahl.eigenePaletten.findIndex((p) => p.id === palette.id); if (name && i >= 0) studio.wahl.eigenePaletten[i].name = name; }} />
    {:else}
      <Liste ohneText beschriftung={M.farbe.palette} wert={palette.id} werte={alle.map((p) => p.id)} name={(id) => palettenName(alle.find((p) => p.id === id) ?? palette)} onwahl={(id) => { studio.wahl.palette = id; bearbeitet = false; }} />
    {/if}
    <div class="mal-farben">
      {#each palette.farben as f, i (i)}
        <Farbtaste farbe={f} titel={bearbeitet ? M.farbe.farbeWeg : f} gewaehlt={!bearbeitet && f === studio.wahl.farbe} onclick={() => (bearbeitet ? farben(palette.farben.filter((_, n) => n !== i)) : studio.farbeSetzen(f))} />
      {/each}
    </div>
    <div class="mal-reihe-tasten">
      <button type="button" class="mal-taste" title={M.farbe.farbeDazu} aria-label={M.farbe.farbeDazu} onclick={farbeDazu}><i class="fa-solid fa-plus" aria-hidden="true"></i></button>
      {#if eigene}
        <button type="button" class="mal-taste" class:an={bearbeitet} title={M.farbe.farbeWeg} aria-label={M.farbe.farbeWeg} aria-pressed={bearbeitet} onclick={() => (bearbeitet = !bearbeitet)}><i class="fa-solid fa-minus" aria-hidden="true"></i></button>
        <button type="button" class="mal-taste" title={M.umbenennen} aria-label={M.umbenennen} onclick={() => (benennt = true)}><i class="fa-solid fa-pen" aria-hidden="true"></i></button>
      {/if}
      <button type="button" class="mal-taste" title={M.duplizieren} aria-label={M.duplizieren} onclick={duplizieren}><i class="fa-regular fa-clone" aria-hidden="true"></i></button>
      <button type="button" class="mal-taste" title={M.farbe.neuePalette} aria-label={M.farbe.neuePalette} onclick={() => paletteDazu(neuePalette(M.farbe.neuePalette, [studio.wahl.farbe]))}><i class="fa-regular fa-square-plus" aria-hidden="true"></i></button>
      <button type="button" class="mal-taste" title={M.farbe.ausBild} aria-label={M.farbe.ausBild} onclick={ausBild}><i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i></button>
      <button type="button" class="mal-taste" title={M.farbe.ausFoto} aria-label={M.farbe.ausFoto} onclick={() => fotowahl?.click()}><i class="fa-regular fa-image" aria-hidden="true"></i></button>
      {#if eigene}<button type="button" class="mal-taste" title={M.entfernen} aria-label={M.entfernen} onclick={entfernen}><i class="fa-solid fa-trash-can" aria-hidden="true"></i></button>{/if}
    </div>
    <input bind:this={fotowahl} type="file" accept="image/*" hidden onchange={(e) => { void ausFoto(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
  {:else if reiter === 'regler'}
    <Regler beschriftung={M.farbe.ring} wert={Math.round(hsv.h)} min={0} max={359} schritt={1} anzeige="{Math.round(hsv.h)}°" onwert={(h) => setzen({ h })} />
    <Regler beschriftung={M.farbe.saettigung} wert={hsv.s} min={0} max={1} anzeige={prozent(hsv.s)} onwert={(s) => setzen({ s })} />
    <Regler beschriftung={M.farbe.helligkeit} wert={hsv.v} min={0} max={1} anzeige={prozent(hsv.v)} onwert={(v) => setzen({ v })} />
    {#each [['r', M.farbe.rot], ['g', M.farbe.gruen], ['b', M.farbe.blau]] as const as [k, name] (k)}
      <Regler beschriftung={name} wert={Math.round(rgb[k] * 255)} min={0} max={255} schritt={1} anzeige={String(Math.round(rgb[k] * 255))} onwert={(w) => studio.farbeSetzen(hexAus({ ...rgb, [k]: w / 255 }))} />
    {/each}
  {:else}
    <Liste ohneText beschriftung={M.farbe.reiter.harmonien} wert={art} werte={HARMONIE_NAMEN} name={(h) => M.harmonien[h]} onwahl={(h) => (art = h)} />
    <div class="mal-farben breit">{#each harmonie(hsv, art).map((f) => hexAus(hsvZuRgb(f))) as f, i (i)}<Farbtaste farbe={f} gewaehlt={f === studio.wahl.farbe} onclick={() => studio.farbeSetzen(f)} />{/each}</div>
    <h3 class="mal-abschnitt">{M.farbe.abstufungen}</h3>
    <div class="mal-farben">{#each abstufungen(studio.wahl.farbe) as f, i (i)}<Farbtaste farbe={f} gewaehlt={f === studio.wahl.farbe} onclick={() => studio.farbeSetzen(f)} />{/each}</div>
  {/if}
  {#if studio.wahl.zuletzt.length}
    <h3 class="mal-abschnitt">{M.farbe.zuletzt}</h3>
    <div class="mal-farben">{#each studio.wahl.zuletzt as f (f)}<Farbtaste farbe={f} gewaehlt={f === studio.wahl.farbe} onclick={() => studio.farbeSetzen(f)} />{/each}</div>
  {/if}
</div>

<style>
  .rad { position: relative; width: min(100%, 236px); aspect-ratio: 1; margin: 0 auto; }
  .ring { position: absolute; inset: 0; border-radius: 50%; touch-action: none; cursor: pointer;
    background: conic-gradient(#f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00);
    -webkit-mask: radial-gradient(closest-side, transparent calc(100% - 23px), #000 calc(100% - 22px)); mask: radial-gradient(closest-side, transparent calc(100% - 23px), #000 calc(100% - 22px)); }
  .zeiger { position: absolute; left: 50%; top: 50%; width: 16px; height: 100%; margin: 0 0 0 -8px; transform-origin: 50% 0; pointer-events: none; }
  .zeiger::before { content: ''; position: absolute; left: 0; top: -8px; width: 16px; height: 16px; border-radius: 50%; background: var(--farbe); border: 2px solid #fff; box-shadow: 0 0 2px rgba(0, 0, 0, 0.7); box-sizing: border-box; }
  .quadrat { position: absolute; inset: 20.5%; border-radius: 4px; touch-action: none; cursor: crosshair; background: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, var(--ton)); }
  .punkt { position: absolute; width: 20px; height: 20px; margin: -10px 0 0 -10px; border-radius: 50%; background: var(--farbe); border: 2px solid #fff; box-shadow: 0 0 3px rgba(0, 0, 0, 0.7); pointer-events: none; }
  .zwei { flex: 1 1 0; height: 36px; border-radius: 5px; background: var(--b); overflow: hidden; border: 1px solid color-mix(in srgb, var(--kt-text) 18%, transparent); }
  .zwei span { display: block; width: 66%; height: 100%; background: var(--a); }
  .mal-farben.breit { grid-template-columns: repeat(auto-fit, minmax(48px, 1fr)); }
</style>
