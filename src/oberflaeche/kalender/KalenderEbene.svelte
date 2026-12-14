<!--
  Ebene über dem Papier des Notizkalenders: getippte Einträge als Chips in ihren Tagesfeldern, "+" je Tag,
  Haken für Aufgaben, "n weitere" bei vollen Tagen, und durchsichtige Tasten auf den Tageszahlen von Monat, Jahr und
  kleinem Kopfmonat, die die Woche öffnen. Die Ebene liegt in der Welt der Fläche (`ebeneSetzen`), alle Maße sind
  Blattpixel. Sie selbst lässt Stift und Finger durch; nur ihre Tasten fangen sie ab, damit dort nichts gezeichnet wird.
-->
<script lang="ts">
  import { eintraegeAm, STICKER, type Eintrag } from '../../kalender/angaben';
  import { EINTRAG_ZEILE, TAG_KNOPF, miniTage, tagesfelder, type Doppelseitenaufbau, type Feld } from '../../kalender/aufbau';
  import { teile, type Tag } from '../../kalender/datum';
  import { T } from '../../texte/huelle';
  import { farbWert } from '../../uebersicht/umschlag';
  import { bestandBilden } from '../../uebersicht/bestand';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { uebersichtOeffnen } from '../dienste/aktionen';
  import { umschlaege } from '../uebersicht/umschlaege.svelte';
  import type { Schreibflaeche } from '../schreibseite/flaeche';
  import { kalenderAendern } from './kalender.svelte';
  import type { KalenderSicht } from './sicht.svelte';

  interface Props {
    sicht: KalenderSicht;
    aufbau: Doppelseitenaufbau;
    flaeche: Schreibflaeche | null;
    schreiben: boolean;
  }

  let { sicht, aufbau, flaeche, schreiben }: Props = $props();

  const K = T.kalender;
  const STICKER_SYMBOL = new Map<string, string>(STICKER);

  /** Mappen des Bereichs, um verknüpfte Mappen mit Titel und Farbe zu zeigen. */
  const mappen = $derived(bestandBilden(arbeitsbereich.zustand.baum, (p) => arbeitsbereich.geaendert(p)).mappen);
  function mappeVon(pfad: string) {
    return mappen.find((m) => m.pfad === pfad);
  }

  let el = $state<HTMLDivElement | null>(null);
  let offen = $state<Tag | null>(null);
  /** Tag unter der Maus: dort erscheint das Plus für einen Eintrag (wie im Entwurf nur beim Überfahren). */
  let ueber = $state<Tag | null>(null);

  // Die Ebene lässt Stift und Finger zur Fläche durch; die Maus über einem Tag wird darum an der Fläche gemessen.
  $effect(() => {
    const ort = el?.closest('.ort');
    if (!ort || !el) return;
    const bewegt = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !el) return void (ueber = null);
      const r = el.getBoundingClientRect();
      const massstab = r.width / Math.max(1, el.offsetWidth);
      const x = (e.clientX - r.left) / massstab;
      const y = (e.clientY - r.top) / massstab;
      ueber = felder.find((f) => f.art === 'tag' && x >= f.x && x <= f.x + f.b && y >= f.y && y <= f.y + f.h)?.tag ?? null;
    };
    const weg = () => (ueber = null);
    ort.addEventListener('pointermove', bewegt as EventListener, { passive: true });
    ort.addEventListener('pointerleave', weg);
    return () => {
      ort.removeEventListener('pointermove', bewegt as EventListener);
      ort.removeEventListener('pointerleave', weg);
    };
  });

  $effect(() => {
    const f = flaeche;
    const e = el;
    if (!f || !e) return;
    f.ebeneSetzen(e);
    return () => f.ebeneSetzen(null);
  });

  const u = $derived(sicht.umgebung);
  const felder = $derived(tagesfelder(aufbau));
  /** Tageszahlen, die die Woche öffnen: Raster des Monats und kleine Monate. */
  const zahlen = $derived.by(() => {
    const aus: { tag: Tag; x: number; y: number; b: number; h: number }[] = [];
    for (const s of [aufbau.links, aufbau.rechts]) {
      for (const f of s.felder) if (f.art === 'zelle' && f.tag && !f.fremd) aus.push({ tag: f.tag, x: f.x, y: f.y, b: Math.min(f.b, 56), h: 40 });
      for (const m of s.minimonate) aus.push(...miniTage(m));
    }
    return aus;
  });

  /**
   * Breite eines Eintrags in Blattpixeln, geschätzt wie der Entwurf ihn setzt (Schrift 18 px, Ränder und Symbole):
   * nebeneinander stehen die Einträge so breit wie ihr Text, solange die Zeile reicht.
   */
  function chipBreite(e: Eintrag): number {
    const symbole = (e.art === 'termin' && e.von ? 1 : 0) + (e.art === 'geburtstag' || e.sticker || e.mitschrift ? 1 : 0) + (e.art === 'aufgabe' ? 1 : 0) + (e.mappe ? 1 : 0);
    const zeichen = (e.art === 'sticker' ? 0 : e.text.length) + (e.art === 'termin' && e.von ? zeit(e).length + 1 : 0);
    return 25 + zeichen * 9.6 + symbole * 27;
  }

  /** Wie viele Einträge nebeneinander in die Zeile passen; fehlt Platz, bleibt einer für "weitere" frei. */
  function nebeneinander(alle: { e: Eintrag }[], breite: number): number {
    let summe = 0;
    for (let i = 0; i < alle.length; i++) {
      summe += Math.min(chipBreite(alle[i].e), breite) + (i ? 9 : 0);
      const rest = i < alle.length - 1 ? 130 : 0;
      if (summe + rest > breite) return Math.max(1, i);
    }
    return alle.length;
  }

  /** Wie viele Chips ein Feld zeigt: untereinander, wo mehrere Zeilen Platz haben, sonst nebeneinander. */
  function platz(f: Feld): { zeilen: number } {
    return { zeilen: Math.max(1, Math.floor(f.eintraege!.h / (f.art === 'zelle' ? ZELLEN_ZEILE : EINTRAG_ZEILE))) };
  }

  /** Zeile eines Eintrags in einer Zelle des Monats: kleiner wie im Entwurf (17 px dort, Blattpixel hier). */
  const ZELLEN_ZEILE = 29;

  function kurz(e: Eintrag): string {
    if (e.art === 'termin' && e.von) return `${zeit(e)} ${e.text}`;
    return e.text;
  }

  /** Uhrzeit eines Termins wie im Entwurf: "14:00-15:30" oder nur der Beginn. */
  function zeit(e: Eintrag): string {
    return e.ende ? `${e.von}-${e.ende}` : (e.von ?? '');
  }

  function datum(t: Tag): string {
    const { tag, monat } = teile(t);
    return K.datum(tag, K.monate[monat - 1]);
  }

  function abhaken(id: string): void {
    if (!u) return;
    void kalenderAendern(u.ordner, (k) => {
      const e = k.eintraege[id];
      if (!e) return k;
      return { ...k, eintraege: { ...k.eintraege, [id]: { ...e, erledigt: !e.erledigt, geaendert: Date.now() } } };
    });
  }

  /** Fängt Stift und Finger ab (nativ, vor der Zeigerbrücke der Fläche), damit eine Taste nicht zum Strich wird. */
  function abschirmen(knoten: HTMLElement) {
    const halt = (e: Event) => e.stopPropagation();
    for (const art of ['pointerdown', 'touchstart', 'mousedown'] as const) knoten.addEventListener(art, halt, { passive: true });
    return {
      destroy() {
        for (const art of ['pointerdown', 'touchstart', 'mousedown'] as const) knoten.removeEventListener(art, halt);
      },
    };
  }
</script>

{#snippet chip(id: string, e: Eintrag, breite: number)}
  <span class="chip" class:ganztag={e.art === 'ganztag'} class:aufgabe={e.art === 'aufgabe'} class:erledigt={e.art === 'aufgabe' && e.erledigt} class:ferien={e.herkunft === 'ferien'}
    style:--farbe={e.art === 'geburtstag' && !e.farbe ? '#d9638f' : farbWert(e.farbe ?? 'blau')} style:max-width={`${breite}px`} use:abschirmen>
    {#if e.art === 'aufgabe'}
      <button class="haken" aria-pressed={!!e.erledigt} title={e.erledigt ? K.eintrag.offen : K.eintrag.erledigt} aria-label={e.erledigt ? K.eintrag.offen : K.eintrag.erledigt}
        disabled={!schreiben} onclick={() => abhaken(id)}><i class={e.erledigt ? 'fa-solid fa-square-check' : 'fa-regular fa-square'}></i></button>
    {/if}
    <button class="text" title={kurz(e)} onclick={() => sicht.eintragOeffnen(id, e.tag)}>
      {#if e.art === 'termin' && e.von}<i class="fa-regular fa-clock"></i><span class="zeit">{zeit(e)}</span>{/if}
      {#if e.art === 'geburtstag'}<i class="fa-solid fa-cake-candles"></i>{/if}
      {#if e.sticker}<i class={STICKER_SYMBOL.get(e.sticker)}></i>{/if}
      {#if e.mitschrift}<i class="fa-regular fa-file-lines"></i>{/if}
      {#if e.art !== 'sticker'}<span>{e.text}</span>{/if}
    </button>
    {#if e.mappe}
      {@const m = mappeVon(e.mappe)}
      <button class="mappe" title={m ? K.eintrag.mappeOeffnen(m.titel) : K.eintrag.mappeFehlt} aria-label={m ? K.eintrag.mappeOeffnen(m.titel) : K.eintrag.mappeFehlt}
        disabled={!m} style:--mappe={m ? farbWert(umschlaege.von(m.pfad).farbe) : undefined} onclick={() => m && void uebersichtOeffnen(m.pfad)}>
        <i class="fa-solid fa-folder"></i>
      </button>
    {/if}
  </span>
{/snippet}

<div class="ebene" bind:this={el} aria-label={K.werkzeuge.leiste}>
  {#each zahlen as z (z.tag + z.x)}
    <button class="zahl" use:abschirmen style:left={`${z.x}px`} style:top={`${z.y}px`} style:width={`${z.b}px`} style:height={`${z.h}px`}
      title={K.kopf.tagOeffnen(datum(z.tag))} aria-label={K.kopf.tagOeffnen(datum(z.tag))} onclick={() => sicht.tagOeffnen(z.tag)}></button>
  {/each}
  {#if u}
    {#each felder as f (f.tag + ':' + f.x + ':' + f.y)}
      {@const r = f.eintraege!}
      {@const alle = eintraegeAm(u.angaben, f.tag!)}
      {@const p = platz(f)}
      {@const fasst = p.zeilen > 1 ? p.zeilen : nebeneinander(alle, r.b)}
      {@const zeigen = alle.length > fasst ? alle.slice(0, p.zeilen > 1 ? fasst - 1 : fasst) : alle}
      <div class="feld" style:left={`${r.x}px`} style:top={`${r.y}px`} style:width={`${r.b}px`} style:height={`${r.h}px`}
        class:untereinander={p.zeilen > 1} class:zelle={f.art === 'zelle'}>
        {#each zeigen as { id, e } (id)}{@render chip(id, e, r.b)}{/each}
        {#if alle.length > zeigen.length}
          <button class="mehr" use:abschirmen onclick={() => (offen = offen === f.tag ? null : f.tag!)}>{K.eintrag.weitere(alle.length - zeigen.length)}</button>
        {/if}
      </div>
      {#if schreiben && f.art === 'tag'}
        <button class="neu" class:sichtbar={ueber === f.tag} use:abschirmen style:left={`${f.x + f.b - TAG_KNOPF}px`} style:top={`${r.y}px`}
          title={K.eintrag.neuAm(datum(f.tag!))} aria-label={K.eintrag.neuAm(datum(f.tag!))} onclick={() => sicht.neuerEintrag(f.tag)}><i class="fa-solid fa-plus"></i></button>
      {/if}
      {#if offen === f.tag}
        <div class="alle kt-schwebend" use:abschirmen style:left={`${r.x}px`} style:top={`${r.y + r.h + 4}px`} style:width={`${Math.max(r.b, 320)}px`}>
          {#each alle as { id, e } (id)}{@render chip(id, e, Math.max(r.b, 320) - 16)}{/each}
        </div>
      {/if}
    {/each}
  {/if}
</div>

<style>
  .ebene {
    position: absolute;
    left: 0;
    top: 0;
    pointer-events: none;
    font-size: 20px;
    line-height: 1;
  }
  .ebene :is(button, .chip, .alle) { pointer-events: auto; }
  .feld {
    position: absolute;
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: 6px;
    overflow: hidden;
  }
  .feld.untereinander { flex-direction: column; align-items: stretch; gap: 0; }
  .feld.untereinander .chip { height: 33px; margin-bottom: 3px; }
  .feld.zelle .chip { height: 26px; margin-bottom: 3px; font-size: 15px; border-radius: 4px; }
  .feld.zelle .chip button { gap: 6px; padding: 0 7px 0 9px; }
  .feld.zelle .mehr { height: 26px; font-size: 15px; white-space: nowrap; text-align: left; padding: 0 4px; }
  /* Getippte Einträge wie im Entwurf Kalender 01 (dort 22 px hoch bei 15 px Schrift, hier in Blattpixeln). */
  .chip {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    height: 33px;
    border-radius: 6px;
    font-size: 18px;
    font-weight: 500;
    background: color-mix(in srgb, var(--farbe) 16%, var(--kal-papier, var(--kt-flaeche-inhalt)));
    color: color-mix(in srgb, var(--farbe) 70%, var(--kal-papier-kopf, var(--kt-text)));
    box-shadow: inset 4.5px 0 0 var(--farbe);
  }
  .chip.ganztag { background: var(--farbe); color: #fff; box-shadow: none; }
  .chip.ganztag i { color: #fff; }
  .chip.aufgabe { background: transparent; box-shadow: none; color: var(--kal-papier-kopf, var(--kt-text)); }
  .chip.aufgabe .text { padding-left: 4px; }
  .chip.ferien { box-shadow: none; background: color-mix(in srgb, var(--farbe) 14%, transparent); color: var(--kt-text-gedimmt); }
  .chip.erledigt { opacity: 0.6; }
  .chip.erledigt .text span { text-decoration: line-through; }
  .chip button {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
    height: 100%;
    padding: 0 12px 0 13px;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  /* Zeilenhöhe über der Schriftgröße, sonst schneidet overflow die Unterlängen ab (g, p, y). */
  .chip .text span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; line-height: 1.35; }
  .chip .text .zeit { flex: none; font-variant-numeric: tabular-nums; opacity: 0.85; }
  .chip .haken { padding: 0 0 0 4px; color: var(--kt-text-gedimmt); }
  .chip.aufgabe .haken i { color: var(--kt-text-gedimmt); }
  /* Verknüpfte Mappe: eigene Taste rechts im Eintrag, in der Farbe der Mappe. */
  .chip .mappe { flex: none; padding: 0 10px 0 4px; }
  .chip .mappe i { color: var(--mappe, var(--kt-text-gedimmt)); font-size: 0.95em; }
  .chip .mappe:disabled { cursor: default; opacity: 0.5; }
  .chip i { color: inherit; font-size: 0.9em; }
  .mehr, .neu {
    border: 0;
    background: none;
    color: var(--kt-text-gedimmt);
    font: inherit;
    cursor: pointer;
  }
  .mehr { flex: none; padding: 0 6px; height: 28px; border-radius: 5px; }
  .mehr:hover, .neu:hover { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  /* Plus zum Tippen eines Eintrags: wie im Entwurf erst, wenn die Maus über dem Tag steht; ohne Maus leise sichtbar. */
  .neu {
    position: absolute;
    width: 40px;
    height: 40px;
    border-radius: 6px;
    opacity: 0;
  }
  .neu.sichtbar, .neu:hover, .neu:focus-visible { opacity: 1; background: var(--kt-flaeche-hover); }
  @media (hover: none) { .neu { opacity: 0.4; } }
  .zahl {
    position: absolute;
    border: 0;
    border-radius: 6px;
    background: transparent;
    cursor: pointer;
  }
  .zahl:hover { background: color-mix(in srgb, var(--kt-akzent) 12%, transparent); }
  .alle {
    position: absolute;
    z-index: 2;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px;
  }
  .alle .chip { height: 32px; }
  @media (hover: none) { .neu { opacity: 0.8; } }
</style>
