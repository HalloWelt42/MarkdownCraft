<!--
  Reiter "Sprache und Stimme" der Einstellungen: Übersetzer und Ersatz aus den Modellen der KiZentrale, die
  Übersetzen können, die Zielsprache, die Stimme zum Vorlesen (mit Probe, eigene Stimmen zuerst), das Tempo
  und das Mitlesen. Ob die Aufnahme bleibt, regelt nur die Vorleseleiste. Die Listen kommen über den Sync-Dienst; ohne
  ihn steht hier, warum es nichts zu wählen gibt.
-->
<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import { anbindungen, type Stimme, type Uebersetzer } from '../../../kern/anbindungen.svelte';
  import { einstellungen } from '../../../kern/einstellungen.svelte';
  import { zahl } from '../../../sprachen/format';
  import { TEMPI } from '../../../sprache/einstellung';
  import { istSprache } from '../../../sprache/sprachen';
  import { T } from '../../../texte/huelle';
  import Schalter from '../../bausteine/Schalter.svelte';
  import { sprachdienst, sprachListe } from '../../dienste/sprachdienst.svelte';
  import { melden } from '../../zustand/meldungen.svelte';

  const S = T.spracheEinstellungen;
  const wahl = einstellungen.sprachdienste;

  const verbunden = $derived(anbindungen.kannUebersetzen() || anbindungen.kannVorlesen());
  const modelle = $derived((sprachdienst.uebersetzer ?? []).filter((m) => m.erlaubt));
  const haupt = $derived(sprachdienst.modellWahl()?.modell ?? '');
  const stimmen = $derived(sprachdienst.stimmen ?? []);
  const sprachen = sprachListe();

  function eignung(m: Uebersetzer): string {
    const namen = S.eignung as Record<string, string>;
    return m.eignung.map((e) => namen[e]).filter(Boolean).slice(0, 1).join('');
  }

  function zustand(id: string): { an: boolean; text: string } | null {
    const m = (sprachdienst.uebersetzer ?? []).find((x) => x.id === id);
    if (!m) return null;
    if (!m.erlaubt) return { an: false, text: S.gesperrt };
    return m.geladen ? { an: true, text: S.bereit } : { an: false, text: S.schlaeft };
  }

  const stimmeName = (s: Stimme) => sprachdienst.stimmeName(s.id);
  const gruppen = $derived(sprachdienst.stimmGruppen());
  /** Die Stimme, die gerade spricht (gewählt oder aufgelöst). */
  const aktuell = $derived(sprachdienst.standardStimme());

  let probe: HTMLAudioElement | null = null;
  let probeUrl = '';
  let probeLaeuft = $state(false);
  let probeAuftrag: AbortController | null = null;

  async function probeHoeren(): Promise<void> {
    probeAuftrag?.abort();
    probe?.pause();
    if (probeLaeuft) {
      probeLaeuft = false;
      return;
    }
    const auftrag = new AbortController();
    probeAuftrag = auftrag;
    probeLaeuft = true;
    try {
      const probeTon = await anbindungen.stimmProbe({ text: S.probeText, stimme: aktuell, tempo: wahl.tempo }, T.sprachdienst.vorlesenFehler, auftrag.signal);
      if (auftrag.signal.aborted) return;
      if (probeUrl) URL.revokeObjectURL(probeUrl);
      probeUrl = URL.createObjectURL(probeTon);
      probe ??= new Audio();
      probe.onended = () => (probeLaeuft = false);
      probe.src = probeUrl;
      await probe.play();
    } catch (fehler) {
      if (auftrag.signal.aborted) return;
      probeLaeuft = false;
      melden(fehler instanceof Error ? fehler.message : String(fehler), 'fehler');
    }
  }

  onMount(() => void sprachdienst.listenHolen(true));
  // Kommt die Verbindung erst nach dem Öffnen, werden die Listen dann geholt.
  let warVerbunden = untrack(() => verbunden);
  $effect(() => {
    if (verbunden && !warVerbunden) void sprachdienst.listenHolen(true);
    warVerbunden = verbunden;
  });
  onDestroy(() => {
    probeAuftrag?.abort();
    probe?.pause();
    if (probeUrl) URL.revokeObjectURL(probeUrl);
  });
</script>

<div class="sprache">
  {#if !verbunden}
    <p class="hinweis">{S.ohneDienst}</p>
  {:else if !sprachdienst.uebersetzer || !sprachdienst.stimmen}
    <p class="hinweis"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> {S.laedt}</p>
  {/if}
  {#if sprachdienst.listenFehler}<p class="hinweis fehler" role="alert">{sprachdienst.listenFehler}</p>{/if}

  <h3 class="unterkopf">{S.uebersetzen}</h3>
  <div class="zeile">
    <div class="beschreibung"><span class="titel">{S.uebersetzer}</span><span class="text">{S.uebersetzerText}</span></div>
    <div class="bedienung spalte">
      <select class="kt-eingabe auswahl" aria-label={S.uebersetzer} value={haupt} disabled={!modelle.length} onchange={(e) => (wahl.uebersetzer = e.currentTarget.value)}>
        {#if !modelle.length}<option value="">{S.keiner}</option>{/if}
        {#each modelle as m (m.id)}<option value={m.id}>{S.modellZeile(m.name, eignung(m))}</option>{/each}
      </select>
      {#if zustand(haupt)}{@const z = zustand(haupt)!}<span class="zustand"><span class="punkt" class:aus={!z.an}></span>{z.text}</span>{/if}
    </div>
  </div>
  <div class="zeile">
    <div class="beschreibung"><span class="titel">{S.ersatz}</span><span class="text">{S.ersatzText}</span></div>
    <div class="bedienung spalte">
      <select class="kt-eingabe auswahl" aria-label={S.ersatz} value={wahl.ersatz} disabled={modelle.length < 2} onchange={(e) => (wahl.ersatz = e.currentTarget.value)}>
        <option value="">{S.keinErsatz}</option>
        {#each modelle.filter((m) => m.id !== haupt) as m (m.id)}<option value={m.id}>{S.modellZeile(m.name, eignung(m))}</option>{/each}
      </select>
      {#if wahl.ersatz && zustand(wahl.ersatz)}{@const z = zustand(wahl.ersatz)!}<span class="zustand"><span class="punkt" class:aus={!z.an}></span>{z.text}</span>{/if}
    </div>
  </div>
  <div class="zeile">
    <div class="beschreibung"><span class="titel">{S.zielsprache}</span><span class="text">{S.zielspracheText}</span></div>
    <div class="bedienung">
      <select class="kt-eingabe auswahl" aria-label={S.zielsprache} value={wahl.zielsprache} onchange={(e) => istSprache(e.currentTarget.value) && (wahl.zielsprache = e.currentTarget.value)}>
        {#each sprachen as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
      </select>
    </div>
  </div>

  <h3 class="unterkopf abstand">{S.vorlesen}</h3>
  <div class="zeile">
    <div class="beschreibung"><span class="titel">{S.stimme}</span><span class="text">{S.stimmeText}</span></div>
    <div class="bedienung reihe">
      <select class="kt-eingabe auswahl" aria-label={S.stimme} value={aktuell} disabled={!stimmen.length} onchange={(e) => (wahl.stimme = e.currentTarget.value)}>
        {#if !stimmen.some((s) => s.id === aktuell)}<option value={aktuell}>{sprachdienst.stimmeName(aktuell)}</option>{/if}
        {#if gruppen.eigene.length}
          <optgroup label={T.vorlesen.deineStimmen}>
            {#each gruppen.eigene as s (s.id)}<option value={s.id}>{stimmeName(s)}</option>{/each}
          </optgroup>
        {/if}
        {#if gruppen.fremd.length}
          <optgroup label={T.vorlesen.fremd}>
            {#each gruppen.fremd as s (s.id)}<option value={s.id}>{stimmeName(s)}</option>{/each}
          </optgroup>
        {/if}
        {#if gruppen.eingebaut.length}
          <optgroup label={T.vorlesen.eingebaut}>
            {#each gruppen.eingebaut as s (s.id)}<option value={s.id}>{stimmeName(s)}</option>{/each}
          </optgroup>
        {/if}
      </select>
      <button type="button" class="kt-knopf rund" title={S.probe} aria-label={S.probe} disabled={!anbindungen.kannVorlesen()} onclick={() => void probeHoeren()}>
        <i class={probeLaeuft ? 'fa-solid fa-stop' : 'fa-solid fa-play'} aria-hidden="true"></i>
      </button>
    </div>
  </div>
  <div class="zeile">
    <div class="beschreibung"><span class="titel">{S.tempo}</span></div>
    <div class="bedienung">
      <div class="kt-segment" role="radiogroup" aria-label={S.tempo}>
        {#each TEMPI as t (t)}
          <button class:aktiv={wahl.tempo === t} role="radio" aria-checked={wahl.tempo === t} onclick={() => (wahl.tempo = t)}>{T.vorlesen.tempoWert(zahl(t, { minimumFractionDigits: 1 }))}</button>
        {/each}
      </div>
    </div>
  </div>
  <div class="zeile">
    <div class="beschreibung"><span class="titel">{S.mitlesen}</span><span class="text">{S.mitlesenText}</span></div>
    <div class="bedienung"><Schalter an={wahl.mitlesen} beschriftung={S.mitlesen} onwechsel={(an) => (wahl.mitlesen = an)} /></div>
  </div>
</div>

<style>
  .unterkopf {
    margin: 0;
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--kt-text-gedimmt);
  }
  .unterkopf.abstand {
    margin-top: var(--kt-abstand-5);
  }
  .zeile {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--kt-abstand-2) var(--kt-abstand-4);
    padding: var(--kt-abstand-3) 0;
    border-bottom: 1px solid var(--kt-linie);
  }
  .beschreibung {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    flex: 1 1 14rem;
    min-width: 0;
  }
  .titel {
    font-weight: 500;
  }
  .text {
    color: var(--kt-text-gedimmt);
    font-size: 0.85rem;
  }
  .bedienung {
    display: flex;
    align-items: center;
    flex: 0 1 auto;
    max-width: 100%;
  }
  .bedienung.spalte {
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
  }
  .bedienung.reihe {
    gap: 6px;
    flex-wrap: wrap;
  }
  .auswahl {
    width: auto;
    min-width: 9rem;
    max-width: 100%;
  }
  .zustand {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.82em;
    color: var(--kt-text-gedimmt);
  }
  .punkt {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--kt-erfolg);
    flex: none;
  }
  .punkt.aus {
    background: var(--kt-text-gedimmt);
  }
  .rund {
    width: var(--kt-knopf);
    padding: 0;
    border-radius: 50%;
  }
  .hinweis {
    margin: 0 0 var(--kt-abstand-3);
    color: var(--kt-text-gedimmt);
    font-size: 0.85rem;
  }
  .hinweis.fehler {
    color: var(--kt-gefahr);
  }
</style>
