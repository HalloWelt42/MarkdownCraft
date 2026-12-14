<!--
  Papierwahl (Entwurf Papier 02): links die Vorlagen als Miniaturen, gegliedert nach Gebrauch (Favoriten,
  oft genutzt, weitere, speziell, eigene), jede Stufe ein Streifen, der in sich seitlich rollt; rechts die Vorschau
  mit Probeschrift, Papiersorte, Oberfläche und die Regler der Vorlage. Die Vorschau öffnet die ganze Seite in
  Originalgröße, so groß wie beim Schreiben. Übernommen wird für das offene Blatt oder für neue Seiten.
-->
<script lang="ts">
  import { bestaetigenDarueber } from '../zustand/dialoge.svelte';
  import { tastatur } from '../../kern/tastaturart';
  import { meldungenAusweichen } from '../bausteine/schicht.svelte';
  import { untrack } from 'svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import {
    LINIENTOENE, MM, PAPIERSORTEN, REGLER, STRUKTUREN, vorlageVon, werteVon,
    type PapierWerte, type ReglerId, type Vorlage, type ZahlRegler,
  } from '../../handschrift/papier/katalog';
  import { papierNormal, type Papier } from '../../handschrift/papier/papier';
  import { EIGENE_HOECHSTENS, eigeneVonPapier, katalogStufen, type EigeneVorlage } from '../../handschrift/papier/wahl';
  import { APP_VARIABLEN, farbenVon, hatSchreibzeilen, seiteMitGrund } from '../../handschrift/papier/zeichnung';
  import { SEITENFORMATE } from '../../handschrift/vorgaben';
  import { T } from '../../texte/huelle';
  import Dialog from '../bausteine/Dialog.svelte';
  import Schalter from '../bausteine/Schalter.svelte';

  export type PapierZiel = 'seite' | 'neue';

  interface Props {
    /** Papier, mit dem die Wahl beginnt. */
    start: Papier;
    /** Wofür übernommen wird; ohne `ziele` gibt es keine Wahl (Heft anlegen: nur neue Seiten). */
    ziel: PapierZiel;
    ziele?: readonly PapierZiel[];
    /** Bildschirmpunkte je Blattpixel beim Schreiben: Die Vollseite zeigt die Seite genau so groß. */
    massstab?: number;
    onuebernehmen: (papier: Papier, ziel: PapierZiel) => void;
    onschliessen: () => void;
  }

  let { start, ziel: zielStart, ziele, massstab = 1, onuebernehmen, onschliessen }: Props = $props();

  const A5 = SEITENFORMATE.find((f) => f.id === 'a5') ?? SEITENFORMATE[0];
  const SEITE = { breite: A5.breiteMm, hoehe: A5.hoeheMm };

  // Arbeitsstand: gewählte Vorlage oder eigene Vorlage, Sorte und Oberfläche, je Vorlage die Abweichungen der Regler.
  const anfang = untrack(() => papierNormal(start));
  // Trägt das Blatt eine eigene Vorlage, ist sie gewählt und nicht ihre Grundlage.
  const anfangsEigene = untrack(() => eigeneVonPapier(einstellungen.papierwahl.eigene, anfang));
  const anfangsId = anfangsEigene?.id ?? anfang.vorlage;
  let auswahl = $state<string>(anfangsId);
  let sorte = $state(anfang.sorte);
  let struktur = $state(anfang.struktur);
  let aenderungen = $state<Record<string, Partial<PapierWerte>>>(anfangsEigene ? {} : { [anfang.vorlage]: anfang.werte });
  let ziel = $state<PapierZiel>(untrack(() => zielStart));
  let suche = $state('');
  let probe = $state(true);
  let vollOffen = $state(false);

  const wahl = einstellungen.papierwahl;
  const eigene = $derived(wahl.eigene);
  const eigeneJe = $derived(new Map(eigene.map((e) => [e.id, e])));
  const istFavorit = (id: string) => wahl.favoriten.includes(id);

  /** Vorlage hinter einer Kennung: eine der Vorlagen oder die Basis einer eigenen. */
  function vorlageZu(id: string): Vorlage {
    const e = eigeneJe.get(id);
    return vorlageVon(e ? e.papier.vorlage : id);
  }
  function nameZu(id: string): string {
    return eigeneJe.get(id)?.name ?? T.papier.vorlagen[id] ?? id;
  }
  /** Papier zu einer Kennung mit den Abweichungen dieser Sitzung (Sorte und Oberfläche gelten für alle). */
  function papierZu(id: string): Papier {
    const e = eigeneJe.get(id);
    const basis = e ? e.papier.werte : {};
    return { vorlage: vorlageZu(id).id, sorte, struktur, werte: { ...basis, ...aenderungen[id] } };
  }

  const papier = $derived(papierZu(auswahl));
  const vorlage = $derived(vorlageZu(auswahl));
  const werte = $derived(werteVon(vorlage, papier.werte));

  const worte = (w: Parameters<NonNullable<Parameters<typeof seiteMitGrund>[3]['worte']>>[0]) => T.papier.worte[w] ?? '';
  let kennungen = 0;
  function bild(p: Papier, kennung: string, mitProbe: boolean, kachel: boolean): string {
    const inhalt = seiteMitGrund(p, SEITE.breite, SEITE.hoehe, {
      ziel: 'ansicht', app: APP_VARIABLEN, kennung, worte, mindestensPx: kachel ? 3 * MM * 0.1 : 0,
      ...(mitProbe ? { probe: T.papier.probeSaetze.split('|') } : {}),
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SEITE.breite} ${SEITE.hoehe}" aria-hidden="true" focusable="false">${inhalt}</svg>`;
  }

  // ---------- Katalog ----------

  const stufen = $derived.by(() => {
    const such = suche.trim().toLocaleLowerCase();
    const passt = (id: string) => !such || nameZu(id).toLocaleLowerCase().includes(such);
    return katalogStufen(wahl, passt, !!such).map((s) => ({ ...s, name: T.papier.stufen[s.id] }));
  });
  const nichtsGefunden = $derived(!!suche.trim() && stufen.every((s) => !s.ids.length));

  // Miniaturen hängen nur an Sorte, Oberfläche und den Werten ihrer Vorlage: gemerkt, damit ein Regler nicht alle
  // Kacheln neu zeichnet.
  const kachelBilder = new Map<string, string>();
  function kachelBild(id: string): string {
    const p = papierZu(id);
    const schluessel = `${id}|${JSON.stringify(p)}`;
    let svg = kachelBilder.get(schluessel);
    if (!svg) {
      svg = bild(p, `kt-pw-k-${++kennungen}`, false, true);
      kachelBilder.set(schluessel, svg);
    }
    return svg;
  }

  // Die gewählte Vorlage ist zu sehen: Jeder Streifen rollt seitlich zu ihr. Steht sie nirgends im Bild (beim Öffnen,
  // nach "Als eigene Vorlage"), rollt der Katalog zur ersten Stelle, an der sie steht (Favoriten oder ihre Stufe).
  let katalogEl = $state<HTMLElement | null>(null);
  function auswahlZeigen(id: string): void {
    const kat = katalogEl;
    if (!kat) return;
    const kacheln = [...kat.querySelectorAll<HTMLElement>('.kachel')].filter((k) => k.dataset.id === id);
    for (const k of kacheln) {
      const streifen = k.parentElement;
      if (!streifen) continue;
      const links = k.offsetLeft - streifen.offsetLeft;
      const sicht = streifen.clientWidth;
      if (links < streifen.scrollLeft) streifen.scrollLeft = Math.max(0, links - 8);
      else if (links + k.offsetWidth > streifen.scrollLeft + sicht) streifen.scrollLeft = links + k.offsetWidth - sicht + 8;
    }
    const rahmen = kat.getBoundingClientRect();
    const imBild = (k: HTMLElement) => {
      const r = k.getBoundingClientRect();
      return r.top >= rahmen.top - 1 && r.bottom <= rahmen.bottom + 1;
    };
    if (kacheln[0] && !kacheln.some(imBild)) kat.scrollTop += kacheln[0].getBoundingClientRect().top - rahmen.top - 8;
  }
  $effect(() => {
    const id = auswahl;
    void stufen;
    requestAnimationFrame(() => auswahlZeigen(id));
  });

  function favoritUmschalten(id: string): void {
    wahl.favoriten = istFavorit(id) ? wahl.favoriten.filter((x) => x !== id) : [...wahl.favoriten, id];
  }

  // ---------- Regler ----------

  function setzen(id: ReglerId, wert: PapierWerte[ReglerId]): void {
    aenderungen = { ...aenderungen, [auswahl]: { ...aenderungen[auswahl], [id]: wert } };
  }
  function reglerName(id: ReglerId): string {
    if (id === 'abstand' && T.papier.reglerJeArt[vorlage.art]) return T.papier.reglerJeArt[vorlage.art];
    if (id === 'luecke' && vorlage.art === 'comic') return T.papier.reglerJeArt.comicLuecke;
    return T.papier.regler[id] ?? id;
  }
  function zahlText(r: ZahlRegler, x: number): string {
    if (x === 0 && r.ohneBeiNull) return T.papier.ohne;
    const nachkomma = r.schritt < 0.1 ? 2 : r.schritt < 1 ? 1 : 0;
    const text = new Intl.NumberFormat(einstellungen.sprache === 'en' ? 'en' : 'de', { maximumFractionDigits: nachkomma }).format(x);
    return T.papier.einheiten[r.einheit](text);
  }
  function wahlText(wert: string): string {
    if (wert === '1') return T.papier.wahl.einer;
    if (wert === '2') return T.papier.wahl.zwei;
    return T.papier.wahl[wert] ?? wert;
  }
  const linieFarbe = (ton: string) => farbenVon(sorte, ton, 'ansicht', APP_VARIABLEN).linie;

  function sorteWaehlen(id: string): void {
    sorte = id;
    const s = PAPIERSORTEN.find((x) => x.id === id);
    if (s?.struktur) struktur = s.struktur;
  }

  // ---------- Fuß ----------

  function zuruecksetzen(): void {
    const { [auswahl]: _weg, ...rest } = aenderungen;
    aenderungen = rest;
  }
  function alsEigene(): void {
    if (wahl.eigene.length >= EIGENE_HOECHSTENS) return;
    const neu: EigeneVorlage = { id: crypto.randomUUID(), name: T.papier.eigeneName(nameZu(auswahl)), papier: papierNormal(papier) };
    wahl.eigene = [...wahl.eigene, neu];
    auswahl = neu.id;
  }
  /** Erst nach ausdrücklicher Bestätigung: Name und Grundlage stehen in der Rückfrage. */
  async function eigeneEntfernen(id: string): Promise<void> {
    const e = eigeneJe.get(id);
    if (!e) return;
    const ja = await bestaetigenDarueber({
      titel: T.papier.eigeneLoeschenFrage(e.name),
      text: T.papier.eigeneLoeschenText,
      knopf: T.papier.eigeneLoeschenKnopf,
      gefahr: true,
      angaben: [
        { name: T.papier.angabeName, wert: e.name },
        { name: T.papier.angabeGrundlage, wert: T.papier.vorlagen[e.papier.vorlage] ?? e.papier.vorlage },
      ],
    });
    if (!ja) return;
    wahl.eigene = wahl.eigene.filter((e) => e.id !== id);
    wahl.favoriten = wahl.favoriten.filter((f) => f !== id);
    if (auswahl === id) auswahl = vorlageZu(id).id;
  }
  function uebernehmen(): void {
    onuebernehmen(papierNormal(papier), ziel);
  }

  const sorteName = $derived(T.papier.sorten[sorte] ?? sorte);
  const vollBreite = $derived(SEITE.breite * MM * massstab);
  const vollHoehe = $derived(SEITE.hoehe * MM * massstab);
</script>

<Dialog titel={T.papier.titel} {onschliessen} breite="breit" voll>
  <div class="papierwahl">
    <div class="kopfzeile">
      {#if ziele && ziele.length > 1}
        <div class="kt-segment" role="radiogroup" aria-label={T.papier.titel}>
          {#each ziele as z (z)}
            <button type="button" role="radio" class:aktiv={ziel === z} aria-checked={ziel === z} onclick={() => (ziel = z)}>
              <span class="lang">{z === 'seite' ? T.papier.fuerSeite : T.papier.fuerNeue}</span>
              <span class="kurz">{z === 'seite' ? T.papier.fuerSeiteKurz : T.papier.fuerNeueKurz}</span>
            </button>
          {/each}
        </div>
      {/if}
      <label class="suche">
        <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
        <input use:tastatur={'suche'} class="kt-eingabe" type="search" bind:value={suche} placeholder={T.papier.suchen} aria-label={T.papier.suchen} data-anfang="filter" />
      </label>
    </div>

    <div class="inhalt">
      <div class="katalog" bind:this={katalogEl}>
        {#if nichtsGefunden}
          <p class="leer">{T.papier.nichtsGefunden}</p>
        {/if}
        {#each stufen as s (s.id)}
          <section class="stufe">
            <h3>{s.name} <span class="anzahl">{s.ids.length}</span></h3>
            {#if !s.ids.length}
              <p class="leer">{T.papier.favoritenLeer}</p>
            {:else}
              <div class="streifen" role="group" aria-label={s.name}>
                {#each s.ids as id (id)}
                  <div class="kachel" class:aktiv={auswahl === id} data-id={id}>
                    <button type="button" class="waehlen" aria-pressed={auswahl === id} title={nameZu(id)} onclick={() => (auswahl = id)}>
                      <span class="blatt">{@html kachelBild(id)}</span>
                      <span class="name">{nameZu(id)}</span>
                    </button>
                    <button type="button" class="stern" class:an={istFavorit(id)}
                      title={istFavorit(id) ? T.papier.ausFavoriten : T.papier.zuFavoriten}
                      aria-label={istFavorit(id) ? T.papier.ausFavoriten : T.papier.zuFavoriten}
                      onclick={(e) => { e.stopPropagation(); favoritUmschalten(id); }}>
                      <i class="{istFavorit(id) ? 'fa-solid' : 'fa-regular'} fa-star"></i>
                    </button>
                  </div>
                {/each}
              </div>
            {/if}
          </section>
        {/each}
      </div>

      <section class="leiste" aria-label={T.papier.titel}>
        <div class="vorschaukopf">
          <b>{nameZu(auswahl)}</b>
          <button type="button" class="kt-symbolknopf stern" class:an={istFavorit(auswahl)}
            title={istFavorit(auswahl) ? T.papier.ausFavoriten : T.papier.zuFavoriten}
            aria-label={istFavorit(auswahl) ? T.papier.ausFavoriten : T.papier.zuFavoriten} onclick={() => favoritUmschalten(auswahl)}>
            <i class="{istFavorit(auswahl) ? 'fa-solid' : 'fa-regular'} fa-star"></i>
          </button>
          {#if eigeneJe.has(auswahl)}
            <button type="button" class="kt-symbolknopf" title={T.papier.eigeneLoeschen} aria-label={T.papier.eigeneLoeschen}
              onclick={() => eigeneEntfernen(auswahl)}><i class="fa-regular fa-trash-can"></i></button>
          {/if}
          <span class="luecke"></span>
          {#if hatSchreibzeilen(vorlage)}
            <span class="probe" title={T.papier.probeHinweis}><span class="kt-klein">{T.papier.probe}</span>
              <Schalter an={probe} beschriftung={T.papier.probe} onwechsel={(an) => (probe = an)} /></span>
          {/if}
          <button type="button" class="kt-knopf flach" title={T.papier.vollseite} aria-label={T.papier.vollseite} onclick={() => (vollOffen = true)}>
            <i class="fa-solid fa-expand"></i>1:1
          </button>
        </div>
        <button type="button" class="buehne" title={T.papier.vollseite} aria-label={T.papier.vollseite} onclick={() => (vollOffen = true)}>
          <span class="vorschau">{@html bild(papier, 'kt-pw-vorschau', probe && hatSchreibzeilen(vorlage), false)}</span>
        </button>

        <section>
          <h3>{T.papier.sorte} <span class="wert">{sorteName}</span></h3>
          <div class="sorten" role="radiogroup" aria-label={T.papier.sorte}>
            {#each PAPIERSORTEN as s (s.id)}
              {@const f = farbenVon(s.id, 'passend', 'ansicht', APP_VARIABLEN)}
              <button type="button" class="sorte" class:aktiv={sorte === s.id} role="radio" aria-checked={sorte === s.id}
                title={T.papier.sorten[s.id]} aria-label={T.papier.sorten[s.id]} onclick={() => sorteWaehlen(s.id)}>
                <span class="muster" style:background-color={f.grund}
                  style:background-image="repeating-linear-gradient(to bottom, transparent 0 6px, {f.linie} 6px 7px)">
                  {#if sorte === s.id}<i class="fa-solid fa-check"></i>{/if}
                </span>
              </button>
            {/each}
          </div>
        </section>

        <section>
          <h3>{T.papier.oberflaeche}</h3>
          <div class="kt-segment" role="radiogroup" aria-label={T.papier.oberflaeche}>
            {#each STRUKTUREN as s (s)}
              <button type="button" role="radio" class:aktiv={struktur === s} aria-checked={struktur === s} onclick={() => (struktur = s)}>{T.papier.strukturen[s]}</button>
            {/each}
          </div>
        </section>

        {#if vorlage.regler.length}
          <section>
            <h3>{T.papier.linienUndMasse}</h3>
            {#each vorlage.regler as id (id)}
              {@const r = REGLER[id]}
              {@const name = reglerName(id)}
              <div class="regler">
                {#if r.art === 'schalter'}
                  <div class="zeile"><span>{name}</span>
                    <Schalter an={!!werte[id]} beschriftung={name} onwechsel={(an) => setzen(id, an)} /></div>
                {:else if r.art === 'ton'}
                  <div class="zeile"><span>{name}</span></div>
                  <div class="toene" role="radiogroup" aria-label={name}>
                    {#each LINIENTOENE as t (t.id)}
                      <button type="button" class="ton" class:aktiv={werte.ton === t.id} role="radio" aria-checked={werte.ton === t.id}
                        onclick={() => setzen('ton', t.id)}><span class="punkt" style:background={linieFarbe(t.id)}></span>{T.papier.toene[t.id]}</button>
                    {/each}
                  </div>
                {:else if r.art === 'wahl'}
                  <div class="zeile"><span>{name}</span></div>
                  <div class="kt-segment" role="radiogroup" aria-label={name}>
                    {#each r.wahl as w (w)}
                      <button type="button" role="radio" class:aktiv={String(werte[id]) === w} aria-checked={String(werte[id]) === w}
                        onclick={() => setzen(id, w)}>{wahlText(w)}</button>
                    {/each}
                  </div>
                {:else}
                  <div class="zeile"><span>{name}</span><span class="wert">{zahlText(r, Number(werte[id]))}</span></div>
                  <input class="spur" type="range" min={r.ohneBeiNull ? 0 : r.min} max={r.max} step={r.schritt} value={werte[id]}
                    aria-label={name} oninput={(e) => setzen(id, Number(e.currentTarget.value))} />
                {/if}
              </div>
            {/each}
          </section>
        {/if}
      </section>
    </div>
  </div>

  {#snippet fuss()}
    <button type="button" class="kt-knopf flach" title={T.papier.vorgabeHinweis} onclick={zuruecksetzen}>
      <i class="fa-solid fa-rotate-left"></i><span class="lang">{T.papier.vorgabe}</span>
    </button>
    <button type="button" class="kt-knopf flach" title={T.papier.alsEigeneHinweis} disabled={wahl.eigene.length >= EIGENE_HOECHSTENS} onclick={alsEigene}>
      <i class="fa-regular fa-bookmark"></i><span class="lang">{T.papier.alsEigene}</span>
    </button>
    <span class="luecke"></span>
    <button type="button" class="kt-knopf primaer" onclick={uebernehmen}>{T.papier.uebernehmen}</button>
  {/snippet}
</Dialog>

{#if vollOffen}
  <!-- Ganze Seite in Originalgröße: so groß, wie das Blatt beim Schreiben erscheint. -->
  <div class="vollseite" use:meldungenAusweichen role="dialog" aria-modal="true" aria-label={T.papier.vollseite} tabindex="-1"
    onkeydown={(e) => e.key === 'Escape' && (e.stopPropagation(), (vollOffen = false))}>
    <header>
      <span class="titel"><b>{nameZu(auswahl)}</b> <span class="kt-gedimmt">{T.papier.vollseiteMasse(sorteName, SEITE.breite, SEITE.hoehe)}</span></span>
      <!-- svelte-ignore a11y_autofocus -->
      <button type="button" class="kt-symbolknopf" autofocus title={T.dialog.schliessen} aria-label={T.dialog.schliessen} onclick={() => (vollOffen = false)}>
        <i class="fa-solid fa-xmark"></i>
      </button>
    </header>
    <div class="flaeche">
      <div class="vollblatt" style:width="{vollBreite}px" style:height="{vollHoehe}px">
        {@html bild(papier, 'kt-pw-voll', probe && hatSchreibzeilen(vorlage), false)}
      </div>
    </div>
  </div>
{/if}

<style>
  .papierwahl { display: flex; flex-direction: column; gap: var(--kt-abstand-3); height: 100%; min-height: 0; }
  .kopfzeile { display: flex; flex-wrap: wrap; gap: var(--kt-abstand-2); align-items: center; }
  .kopfzeile .kurz { display: none; }
  .suche { flex: 1 1 10rem; display: flex; align-items: center; gap: var(--kt-abstand-2); max-width: 20rem; margin-left: auto; color: var(--kt-text-gedimmt); }
  .suche input { flex: 1; min-width: 0; }
  .inhalt { flex: 1; display: flex; min-height: 0; gap: var(--kt-abstand-3); }
  .katalog { flex: 1; min-width: 0; overflow-y: auto; background: var(--kt-flaeche-leiste); border-radius: 4px; padding: var(--kt-abstand-2) 0; }
  .stufe h3, .leiste h3 { margin: var(--kt-abstand-2) var(--kt-abstand-3); font-size: 0.8rem; font-weight: 600; color: var(--kt-text-gedimmt); }
  .leiste h3 { margin: var(--kt-abstand-3) 0 var(--kt-abstand-2); }
  .anzahl, .wert { font-weight: 400; }
  .leer { margin: var(--kt-abstand-2) var(--kt-abstand-3); color: var(--kt-text-gedimmt); font-size: 0.85rem; }
  /* Jede Stufe rollt in sich seitlich: die Liste bleibt kurz, egal wie viele Vorlagen es gibt. */
  .streifen { display: grid; grid-auto-flow: column; grid-auto-columns: 6.5rem; gap: var(--kt-abstand-2); overflow-x: auto; padding: 2px var(--kt-abstand-3) var(--kt-abstand-2); scroll-snap-type: x proximity; }
  .kachel { position: relative; border-radius: 4px; scroll-snap-align: start; min-width: 0; }
  .waehlen { display: flex; flex-direction: column; gap: 4px; width: 100%; padding: 6px; border: 0; border-radius: 4px; background: none; color: inherit; text-align: left; cursor: pointer; }
  .kachel:hover { background: var(--kt-flaeche-hover); }
  .kachel.aktiv { background: var(--kt-flaeche-aktiv); }
  .kachel.aktiv .name { color: var(--kt-text); font-weight: 600; }
  .blatt { display: block; aspect-ratio: 148 / 210; width: 100%; box-shadow: 0 1px 3px rgb(0 0 0 / 0.18); border-radius: 2px; overflow: hidden; }
  .blatt :global(svg), .vorschau :global(svg), .vollblatt :global(svg) { display: block; width: 100%; height: 100%; }
  .name { display: block; font-size: 0.78rem; line-height: 1.2; color: var(--kt-text-gedimmt); min-height: 2.4em; overflow-wrap: anywhere; }
  .stern { position: absolute; top: 8px; right: 8px; width: 1.7rem; height: 1.7rem; border: 0; border-radius: 4px; background: var(--kt-flaeche-schwebend); color: var(--kt-text-gedimmt); opacity: 0; }
  .stern.an { color: var(--kt-warnung); opacity: 1; }
  .kachel:hover .stern, .kachel:focus-within .stern { opacity: 1; }
  @media (pointer: coarse) { .stern { opacity: 1; } }
  .leiste { width: 20rem; max-width: 45%; flex: none; overflow-y: auto; padding-right: 2px; }
  .vorschaukopf { display: flex; flex-wrap: wrap; align-items: center; gap: var(--kt-abstand-1); }
  .vorschaukopf b { flex: 1 1 auto; min-width: 0; hyphens: manual; overflow-wrap: break-word; }
  .vorschaukopf .stern { position: static; opacity: 1; background: none; }
  .luecke { flex: 1; }
  .probe { display: inline-flex; white-space: nowrap; align-items: center; gap: var(--kt-abstand-1); color: var(--kt-text-gedimmt); }
  .buehne { display: flex; justify-content: center; width: 100%; margin-top: var(--kt-abstand-2); padding: var(--kt-abstand-3); border: 0; border-radius: 4px; background: var(--kt-flaeche-leiste); cursor: zoom-in; }
  .vorschau { display: block; width: 100%; max-width: 15rem; aspect-ratio: 148 / 210; box-shadow: 0 2px 8px rgb(0 0 0 / 0.22); }
  .sorten { display: flex; flex-wrap: wrap; gap: 4px; }
  .sorte { width: 2.4rem; height: 2.4rem; padding: 3px; border: 0; border-radius: 4px; background: transparent; }
  .sorte:hover { background: var(--kt-flaeche-hover); }
  .sorte.aktiv { background: var(--kt-flaeche-aktiv); }
  .muster { display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; border-radius: 3px; box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.12); color: var(--kt-akzent); }
  .regler { margin-bottom: var(--kt-abstand-3); }
  .zeile { display: flex; align-items: center; justify-content: space-between; gap: var(--kt-abstand-2); font-size: 0.85rem; }
  .zeile .wert { color: var(--kt-text-gedimmt); font-variant-numeric: tabular-nums; }
  .spur { width: 100%; accent-color: var(--kt-akzent); }
  .toene { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
  .ton { display: inline-flex; align-items: center; gap: 6px; padding: 3px 8px; border: 0; border-radius: 4px; background: transparent; color: var(--kt-text-gedimmt); font-size: 0.8rem; }
  .ton:hover { background: var(--kt-flaeche-hover); }
  .ton.aktiv { background: var(--kt-flaeche-aktiv); color: var(--kt-text); font-weight: 600; }
  .punkt { width: 0.8rem; height: 0.8rem; border-radius: 50%; box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.15); }
  .vollseite { position: fixed; inset: 0; z-index: 60; display: flex; flex-direction: column; background: var(--kt-flaeche-leiste); }
  .vollseite header .titel { flex: 1; min-width: 0; }
  .vollseite header { display: flex; align-items: center; gap: var(--kt-abstand-3); padding: calc(var(--kt-rand-oben, 0px) + var(--kt-abstand-2)) var(--kt-abstand-3) var(--kt-abstand-2); background: var(--kt-flaeche-inhalt); }
  .vollseite .flaeche { flex: 1; overflow: auto; padding: var(--kt-abstand-4, 1.5rem); display: flex; justify-content: center; align-items: flex-start; }
  .vollblatt { flex: none; box-shadow: 0 2px 12px rgb(0 0 0 / 0.25); }
  /* Schmal (iPad mini hoch, große Schrift): Katalog über der Leiste, kurze Beschriftungen. */
  @media (max-width: 760px) {
    .inhalt { flex-direction: column; overflow-y: auto; }
    .katalog { flex: none; overflow: visible; }
    .leiste { width: 100%; max-width: none; overflow: visible; }
    .kopfzeile .lang { display: none; }
    .kopfzeile .kurz { display: inline; }
  }
</style>
