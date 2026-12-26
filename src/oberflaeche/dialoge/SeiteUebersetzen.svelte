<!--
  Seite übersetzen: zeigt Original und Übersetzung Block für Block nebeneinander, während die Abschnitte
  nacheinander übersetzt werden. Übersetzt werden Überschriften, Absätze, Listen, Tabellenzellen und Bildbeschreibungen;
  Code, Formeln, Seitenverweise, Adressen und Eigenschaften bleiben wörtlich (src/sprache/zerlegung.ts). Übernommen
  wird als neue Seite neben dieser oder an ihrer Stelle; Ersetzen ist ein Schritt, den Rückgängig zurücknimmt.
-->
<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import Dialog from '../bausteine/Dialog.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { dokumente } from '../../kern/dokument.svelte';
  import { istSprache } from '../../sprache/sprachen';
  import { PLATZHALTER, zerlegen, zusammensetzen, type Block, type BleibtArt, type Stueck } from '../../sprache/zerlegung';
  import { T } from '../../texte/huelle';
  import { uebersetzungAnlegen } from '../dienste/aktionen';
  import { sprachdienst, sprachListe, sprachName, stapeln } from '../dienste/sprachdienst.svelte';
  import { dialogSchliessen } from '../zustand/dialoge.svelte';
  import { melden } from '../zustand/meldungen.svelte';
  import { sitzung } from '../zustand/sitzung.svelte';

  const U = T.seiteUebersetzen;
  const ARTEN_JA = ['ueberschrift', 'absatz', 'tabelle', 'bild'] as const;
  const ARTEN_BLEIBT = ['code', 'formel', 'verweis', 'eigenschaften'] as const;

  // Die Seite beim Öffnen: Was übersetzt wird, steht damit fest.
  const editor = untrack(() => sitzung.editor);
  const dokument = untrack(() => dokumente.zustand.aktuell);
  const zerlegung = zerlegen(untrack(() => editor?.markdown() ?? ''));
  const titel = untrack(() => dokument?.titel ?? '');
  const sprachen = sprachListe();

  let von = $state('');
  let erkannt = $state('');
  let nach = $state(untrack(() => einstellungen.sprachdienste.zielsprache));
  let modell = $state('');
  let wie = $state<'neu' | 'ersetzen'>('neu');
  let fertig = $state.raw(new Map<number, string>());
  let unveraendert = $state.raw<number[]>([]);
  let stapel = $state({ n: 0, von: 0 });
  let laeuft = $state(false);
  let fehler = $state('');
  let auftrag: AbortController | null = null;

  const modelle = $derived.by(() => {
    const wahl = sprachdienst.modellWahl();
    const liste = (sprachdienst.uebersetzer ?? []).filter((m) => m.erlaubt);
    return [
      ...liste.filter((m) => m.id === wahl?.modell).map((m) => ({ id: m.id, name: U.haupt(m.name) })),
      ...liste.filter((m) => m.id === wahl?.ersatz).map((m) => ({ id: m.id, name: U.ersatz(m.name) })),
      ...liste.filter((m) => m.id !== wahl?.modell && m.id !== wahl?.ersatz).map((m) => ({ id: m.id, name: m.name })),
    ];
  });
  const alleFertig = $derived(fertig.size + unveraendert.filter((i) => !fertig.has(i)).length >= zerlegung.stuecke.length && !laeuft);
  const neuerTitel = $derived(U.neuerTitel(titel, sprachName(nach)));

  async function uebersetzen(): Promise<void> {
    auftrag?.abort();
    const dieser = new AbortController();
    auftrag = dieser;
    fertig = new Map();
    unveraendert = [];
    fehler = '';
    stapel = { n: 0, von: 0 };
    if (!zerlegung.stuecke.length) {
      fehler = U.nichts;
      return;
    }
    laeuft = true;
    stapel = { n: 1, von: Math.max(1, stapeln(zerlegung.stuecke.map((s) => s.text)).stapel.length) };
    try {
      await sprachdienst.listenHolen();
      if (!modell) modell = sprachdienst.modellWahl()?.modell ?? '';
      const u = await sprachdienst.uebersetzen(
        zerlegung.stuecke.map((s) => s.text),
        nach,
        dieser.signal,
        {
          von: von || undefined,
          modell: modell || undefined,
          fortschritt: (f, n, gesamt) => {
            if (dieser.signal.aborted) return;
            fertig = new Map(f);
            stapel = { n: Math.min(n + 1, gesamt), von: gesamt };
          },
        },
      );
      if (dieser.signal.aborted) return;
      unveraendert = u.unveraendert;
      if (!von && u.von) erkannt = u.von;
    } catch (f) {
      if (dieser.signal.aborted) return;
      const text = f instanceof Error ? f.message : String(f);
      fehler = fertig.size ? U.abgebrochen(text) : text;
    } finally {
      if (auftrag === dieser) laeuft = false;
    }
  }

  // Beim Öffnen und bei jeder anderen Wahl von Sprache oder Modell neu.
  $effect(() => {
    void von;
    void nach;
    void modell;
    untrack(() => void uebersetzen());
  });

  onDestroy(() => auftrag?.abort());

  function nachWaehlen(id: string): void {
    if (!istSprache(id)) return;
    nach = id;
    einstellungen.sprachdienste.zielsprache = id;
  }

  /** Markdown-Maskierung wie `\[` gehört zur Datei, nicht zum lesbaren Text des Vergleichs. */
  const ohneMaske = (text: string) => text.replace(/\\([\\`*_{}[\]()#+\-.!|~$<>=])/g, '$1');

  /** Text mit Platzhaltern als Teile, das Geschützte hervorgehoben. */
  function teile(text: string, schutz: readonly string[]): { text: string; geschuetzt: boolean }[] {
    const aus: { text: string; geschuetzt: boolean }[] = [];
    let ab = 0;
    for (const t of text.matchAll(new RegExp(PLATZHALTER.source, 'g'))) {
      if (t.index > ab) aus.push({ text: ohneMaske(text.slice(ab, t.index)), geschuetzt: false });
      aus.push({ text: schutz[Number(t[1]) - 1] ?? t[0], geschuetzt: true });
      ab = t.index + t[0].length;
    }
    if (ab < text.length) aus.push({ text: ohneMaske(text.slice(ab)), geschuetzt: false });
    return aus;
  }

  function stuecke(b: Block): Stueck[] {
    return b.stuecke.map((i) => zerlegung.stuecke[i]);
  }

  function blockFertig(b: Block): boolean {
    return b.stuecke.every((i) => fertig.has(i) || unveraendert.includes(i));
  }

  function bleibtText(art: Block['art']): string {
    return U.bleibtZeile[art as BleibtArt] ?? '';
  }

  async function uebernehmen(): Promise<void> {
    if (!alleFertig) return;
    const uebersetzt = zerlegung.stuecke.map((_, i) => fertig.get(i) ?? null);
    const inhalt = zusammensetzen(zerlegung, uebersetzt);
    if (sitzung.editor !== editor || dokumente.zustand.aktuell !== dokument || !editor || !dokument) {
      melden(U.seiteGewechselt, 'fehler');
      dialogSchliessen();
      return;
    }
    if (wie === 'ersetzen') {
      editor.inhaltErsetzen?.(inhalt);
      dialogSchliessen();
      melden(U.ersetzt);
      return;
    }
    dialogSchliessen();
    if (dokument.pfad && (await uebersetzungAnlegen(dokument.pfad, neuerTitel, inhalt))) melden(U.angelegt(neuerTitel));
  }
</script>

{#snippet text(stueck: Stueck, inhalt: string)}
  {#each teile(inhalt, stueck.schutz) as t, i (i)}{#if t.geschuetzt}<span class="geschuetzt">{t.text}</span>{:else}{t.text}{/if}{/each}
{/snippet}

<Dialog titel={U.titel} breite="vergleich" voll onschliessen={dialogSchliessen}>
  <div class="leiste">
    <label>
      {U.von}
      <select class="kt-eingabe feld" value={von} onchange={(e) => (von = e.currentTarget.value)}>
        <option value="">{erkannt ? U.erkannt(sprachName(erkannt)) : U.automatisch}</option>
        {#each sprachen as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
      </select>
    </label>
    <label>
      {U.nach}
      <select class="kt-eingabe feld" value={nach} onchange={(e) => nachWaehlen(e.currentTarget.value)}>
        {#each sprachen as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
      </select>
    </label>
    <label>
      {U.modell}
      <select class="kt-eingabe feld" value={modell || sprachdienst.modellWahl()?.modell || ''} disabled={!modelle.length} onchange={(e) => (modell = e.currentTarget.value)}>
        {#each modelle as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
      </select>
    </label>
  </div>
  <div class="umfang" aria-label={`${U.wirdUebersetzt}, ${U.bleibt}`}>
    {#each ARTEN_JA as a (a)}<span class="pille ja" title={U.wirdUebersetzt}><i class="fa-solid fa-check" aria-hidden="true"></i>{U.arten[a]}</span>{/each}
    {#each ARTEN_BLEIBT as a (a)}<span class="pille" title={U.bleibt}><i class="fa-solid fa-lock" aria-hidden="true"></i>{U.arten[a]}</span>{/each}
  </div>
  <div class="vergleich">
    <div class="zeile kopfzeile"><div>{sprachName(von || erkannt || 'de')}</div><div>{sprachName(nach)}</div></div>
    {#each zerlegung.bloecke as b, i (i)}
      {#if b.stuecke.length === 0}
        <div class="zeile bleibt">
          <div><pre>{b.quelle.trim()}</pre></div>
          <div><pre>{b.quelle.trim()}</pre><span class="hinweis"><i class="fa-solid fa-lock" aria-hidden="true"></i> {bleibtText(b.art)}</span></div>
        </div>
      {:else}
        {@const fertigBlock = blockFertig(b)}
        <div class="zeile" class:laeuft={!fertigBlock} class:ueberschrift={b.art === 'ueberschrift'}>
          <div>
            {#each stuecke(b) as s, k (k)}<p>{@render text(s, s.text)}</p>{/each}
          </div>
          <div>
            {#if fertigBlock}
              {#each b.stuecke as nr, k (k)}
                {@const s = zerlegung.stuecke[nr]}
                <p class:unveraendert={unveraendert.includes(nr)}>{@render text(s, fertig.get(nr) ?? s.text)}</p>
              {/each}
            {:else if laeuft}
              <span class="leise"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> {U.laeuft}</span>
            {/if}
          </div>
        </div>
      {/if}
    {/each}
  </div>

  {#snippet fuss()}
    <div class="info" aria-live="polite">
      {#if fehler}
        <span class="fehler">{fehler}</span>
      {:else if laeuft}
        {U.abschnitt(stapel.n, stapel.von)}<span class="balken"><b style:width="{stapel.von ? Math.round(((stapel.n - 1) / stapel.von) * 100) : 0}%"></b></span>
      {:else if alleFertig}
        {U.fertig}{#if unveraendert.length}. {U.teilweise(unveraendert.length)}{/if}
      {/if}
      <br /><span>{U.hinweis}</span>
    </div>
    <div class="kt-segment wahl" role="radiogroup">
      <button class:aktiv={wie === 'neu'} role="radio" aria-checked={wie === 'neu'} onclick={() => (wie = 'neu')}>{U.alsNeue(neuerTitel)}</button>
      <button class:aktiv={wie === 'ersetzen'} role="radio" aria-checked={wie === 'ersetzen'} onclick={() => (wie = 'ersetzen')}>{U.ersetzen}</button>
    </div>
    <button class="kt-knopf aktion" onclick={dialogSchliessen}>{U.abbrechen}</button>
    <button class="kt-knopf primaer aktion" disabled={!alleFertig || !!fehler} onclick={() => void uebernehmen()}>
      <i class="fa-solid fa-check" aria-hidden="true"></i>{U.uebernehmen}
    </button>
  {/snippet}
</Dialog>

<style>
  .leiste {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 18px;
    padding: 4px 0 12px;
  }
  .leiste label {
    color: var(--kt-text-gedimmt);
    font-size: 0.92em;
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .feld {
    width: auto;
    min-width: 9.5rem;
    min-height: 2rem;
    padding: 0 8px;
  }
  .umfang {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 0 0 12px;
    font-size: 0.88em;
  }
  .pille {
    padding: 2px 8px;
    border-radius: 3px;
    background: var(--kt-flaeche-hover);
    color: var(--kt-text-gedimmt);
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  .pille.ja {
    background: var(--kt-akzent-flaeche);
    color: var(--kt-akzent);
  }
  .vergleich {
    flex: 1;
    min-height: 0;
    overflow: auto;
    margin: 0 calc(-1 * var(--kt-abstand-5));
    border-top: 1px solid var(--kt-linie);
  }
  .zeile {
    display: grid;
    grid-template-columns: 1fr 1fr;
    border-bottom: 1px solid var(--kt-linie);
  }
  .zeile > div {
    padding: 10px var(--kt-abstand-5);
    line-height: 1.5;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .zeile > div + div {
    border-left: 1px solid var(--kt-linie);
  }
  .zeile p {
    margin: 0;
  }
  .zeile p + p {
    margin-top: 0.35em;
  }
  .kopfzeile > div {
    font-size: 0.82em;
    font-weight: 600;
    color: var(--kt-text-gedimmt);
    padding-top: 8px;
    padding-bottom: 8px;
    background: var(--kt-flaeche-leiste, var(--kt-flaeche-hover));
    position: sticky;
    top: 0;
    z-index: 1;
  }
  .ueberschrift > div {
    font-weight: 600;
    font-size: 1.1em;
  }
  .bleibt > div + div,
  .laeuft > div + div,
  .leise {
    color: var(--kt-text-gedimmt);
  }
  .unveraendert {
    color: var(--kt-warnung);
  }
  .hinweis {
    font-size: 0.82em;
    color: var(--kt-text-gedimmt);
    display: block;
    margin-top: 4px;
  }
  pre {
    margin: 0;
    font-family: var(--kt-schrift-code, ui-monospace, monospace);
    font-size: 0.88em;
    background: var(--kt-flaeche-hover);
    padding: 6px 10px;
    border-radius: 4px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .geschuetzt {
    background: var(--kt-flaeche-hover);
    border-radius: 3px;
    padding: 0 3px;
  }
  .info {
    font-size: 0.9em;
    color: var(--kt-text-gedimmt);
    flex: 1;
    min-width: 14rem;
    align-self: center;
  }
  .fehler {
    color: var(--kt-gefahr);
  }
  .balken {
    height: 4px;
    background: var(--kt-flaeche-hover);
    border-radius: 2px;
    overflow: hidden;
    width: 140px;
    display: inline-block;
    vertical-align: middle;
    margin-left: 8px;
  }
  .balken b {
    display: block;
    height: 100%;
    background: var(--kt-akzent);
  }
  .wahl {
    align-self: center;
  }
  .wahl button {
    white-space: nowrap;
  }
  @media (max-width: 37.5rem) {
    .zeile {
      grid-template-columns: 1fr;
    }
    .zeile > div + div {
      border-left: 0;
      border-top: 1px dashed var(--kt-linie);
    }
    .kopfzeile {
      display: none;
    }
    .wahl button {
      white-space: normal;
    }
  }
</style>
