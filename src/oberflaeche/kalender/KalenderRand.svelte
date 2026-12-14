<!--
  Rand des Buchs im Notizkalender (Entwurf Kalender 01): Monatsregister rechts am Buch, Lesezeichen "Heute"
  oben an der rechten Seite (kurz, wenn heute nicht auf der Doppelseite liegt), Eselsohren in den unteren Ecken zum
  Blättern, hochkant dazu Pfeile seitlich und zwei Punkte unter dem Blatt für die linke und rechte Seite. Alles liegt
  in Pixeln der Fläche am Papier, dessen Lage die Schreibfläche meldet; es folgt dem Papier beim Zoomen nicht mit,
  sondern bleibt so groß wie im Entwurf. Am Telefon bleiben nur das Lesezeichen und die Eselsohren (geblättert wird
  mit Wischen, für Register ist kein Platz).
-->
<script lang="ts">
  import type { Monat } from '../../kalender/datum';
  import type { Rahmen } from '../../handschrift/modell';
  import { T } from '../../texte/huelle';
  import { anzeige } from '../zustand/anzeige.svelte';
  import type { KalenderSicht } from './sicht.svelte';

  interface Props {
    sicht: KalenderSicht;
    /** Sichtbares Papier in Pixeln der Fläche (null: noch nicht gemeldet). */
    lage: Rahmen | null;
    /** Offene Hälfte hochkant, sonst null (ganze Doppelseite). */
    haelfte: 'links' | 'rechts' | null;
    /** Telefon: nur Lesezeichen und Eselsohren. */
    telefon: boolean;
  }

  let { sicht, lage, haelfte, telefon }: Props = $props();

  const K = T.kalender;
  const monate = $derived(sicht.monate);
  const offen = $derived(sicht.monat);

  function kurz(m: Monat): string {
    return K.monate[+m.slice(5, 7) - 1].slice(0, 3);
  }

  /** Rechte Seite (quer die rechte Hälfte des Buchs, hochkant die sichtbare Seite) für das Lesezeichen. */
  const rechteSeite = $derived.by(() => {
    if (!lage) return null;
    if (haelfte) return lage;
    return { x0: (lage.x0 + lage.x1) / 2, y0: lage.y0, x1: lage.x1, y1: lage.y1 };
  });

  /** Eselsohren: quer beide unteren Außenecken, hochkant die Außenecke der sichtbaren Seite. */
  const ecken = $derived(haelfte ? [haelfte] : (['links', 'rechts'] as const));
</script>

{#if lage}
  <div class="rand kt-nicht-drucken" class:dunkel={anzeige.dunkel}>
    {#if rechteSeite}
      {@const hoehe = lage.y1 - lage.y0}
      <span class="band" class:weg={!sicht.heuteHier} aria-hidden="true"
        style:left={`${rechteSeite.x1 - (rechteSeite.x1 - rechteSeite.x0) * 0.27 - 18}px`}
        style:top={`${lage.y0 - 12}px`} style:height={`${(sicht.heuteHier ? 0.105 : 0.04) * hoehe}px`}>
        {#if sicht.heuteHier}<span>{K.kopf.heute}</span>{/if}
      </span>
    {/if}

    {#each ecken as seite (seite)}
      <button class="ecke {seite}" title={seite === 'links' ? K.kopf.zurueck : K.kopf.weiter} aria-label={seite === 'links' ? K.kopf.zurueck : K.kopf.weiter}
        style:left={`${seite === 'links' ? lage.x0 : lage.x1 - 34}px`} style:top={`${lage.y1 - 34}px`}
        onclick={() => sicht.blaettern(seite === 'links' ? -1 : 1)}></button>
    {/each}

    {#if !telefon && monate.length > 1}
      <nav class="laschen" aria-label={K.kopf.register} style:left={`${lage.x1}px`} style:top={`${lage.y0 + (lage.y1 - lage.y0) * 0.04}px`}
        style:height={`${(lage.y1 - lage.y0) * 0.92}px`}>
        {#each monate as m (m)}
          <button class="lasche" class:an={m === offen} aria-current={m === offen ? 'page' : undefined} title={K.monatJahr(K.monate[+m.slice(5, 7) - 1], m.slice(0, 4))}
            onclick={() => sicht.monatZeigen(m)}>{kurz(m)}</button>
        {/each}
      </nav>
    {/if}

    {#if haelfte && !telefon}
      <button class="wisch links" title={K.kopf.zurueck} aria-label={K.kopf.zurueck} style:top={`${(lage.y0 + lage.y1) / 2}px`}
        onclick={() => sicht.blaettern(-1)}><i class="fa-solid fa-chevron-left" aria-hidden="true"></i></button>
      <button class="wisch rechts" title={K.kopf.weiter} aria-label={K.kopf.weiter} style:top={`${(lage.y0 + lage.y1) / 2}px`}
        onclick={() => sicht.blaettern(1)}><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>
      <span class="punkte" role="group" aria-label={haelfte === 'links' ? K.kopf.seiteLinks : K.kopf.seiteRechts}
        style:left={`${(lage.x0 + lage.x1) / 2}px`} style:top={`${lage.y1 + 26}px`}>
        <button class="punkt" class:an={haelfte === 'links'} aria-pressed={haelfte === 'links'} title={K.kopf.seiteLinks} aria-label={K.kopf.seiteLinks}
          onclick={() => sicht.haelfteZeigen('links')}></button>
        <button class="punkt" class:an={haelfte === 'rechts'} aria-pressed={haelfte === 'rechts'} title={K.kopf.seiteRechts} aria-label={K.kopf.seiteRechts}
          onclick={() => sicht.haelfteZeigen('rechts')}></button>
      </span>
    {/if}
  </div>
{/if}

<style>
  /* Maße und Farben wie im Entwurf Kalender 01. */
  .rand { position: absolute; inset: 0; pointer-events: none; z-index: 2; overflow: hidden; }
  .rand > *, .laschen > * { pointer-events: auto; }
  button { border: 0; padding: 0; background: none; font: inherit; color: inherit; cursor: pointer; }

  .band {
    position: absolute; width: 18px; z-index: 4; pointer-events: none; display: flex; justify-content: center;
    background: linear-gradient(90deg, #a51f1f, #d23a3a 50%, #a51f1f); clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 94%, 0 100%);
  }
  .band span { writing-mode: vertical-rl; color: #fff; font-size: 10px; font-weight: 600; letter-spacing: 0.08em; margin-top: 12px; text-transform: uppercase; }
  .band.weg { opacity: 0.75; }

  .ecke { position: absolute; width: 34px; height: 34px; z-index: 3; }
  .ecke.links { background: linear-gradient(45deg, var(--kal-ecke) 0 46%, rgba(0, 0, 0, 0.12) 50%, transparent 54%); border-bottom-left-radius: 6px; }
  .ecke.rechts { background: linear-gradient(-45deg, var(--kal-ecke) 0 46%, rgba(0, 0, 0, 0.12) 50%, transparent 54%); border-bottom-right-radius: 6px; }

  .laschen { position: absolute; display: flex; flex-direction: column; gap: 3px; z-index: 1; pointer-events: none; }
  .lasche {
    flex: 1; width: 34px; min-height: 0; border-radius: 0 6px 6px 0; display: flex; align-items: center; justify-content: center;
    font-size: 0.72em; font-weight: 600; color: #39414d; writing-mode: vertical-rl;
  }
  .lasche:nth-child(3n + 1) { background: #f3d9a4; }
  .lasche:nth-child(3n + 2) { background: #bfe0cf; }
  .lasche:nth-child(3n) { background: #c9d7f2; }
  .lasche.an { width: 44px; color: #11161f; box-shadow: 2px 0 6px rgba(0, 0, 0, 0.18); }
  .dunkel .lasche { filter: brightness(0.78) saturate(0.9); }
  .dunkel .lasche.an { filter: none; }

  .wisch {
    position: absolute; transform: translateY(-50%); color: var(--kt-text-gedimmt); font-size: 1.2em;
    width: max(34px, var(--kt-tippziel)); height: max(44px, var(--kt-tippziel)); display: flex; align-items: center; justify-content: center;
  }
  .wisch.links { left: 0; }
  .wisch.rechts { right: 0; }

  .punkte { position: absolute; transform: translateX(-50%); display: flex; gap: 0; }
  .punkt { width: max(22px, calc(var(--kt-tippziel) * 0.6)); height: max(22px, calc(var(--kt-tippziel) * 0.6)); display: flex; align-items: center; justify-content: center; }
  .punkt::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--kal-punkt); }
  .punkt.an::before { background: var(--kt-text); }
</style>
