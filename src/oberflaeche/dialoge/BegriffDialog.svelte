<!--
  Begriff anlegen, umbenennen, umlenken, zusammenlegen oder in eine andere Mappe legen. Das Ziel
  wählt man aus den Seiten (Suche) oder tippt eine Adresse bzw. `-> Begriff`; "Gilt für" wählt den ganzen Bereich
  oder eine Mappe. Vor jeder Änderung zeigt der Dialog die Stellen, die sich ändern.
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { untrack } from 'svelte';
  import type { FehlerArt } from '../../ablage/schnittstelle';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { endung } from '../../kern/pfade';
  import { gleicherBegriff, mappeSchluessel } from '../../kern/begriffe/tabelle';
  import { mappenKetteAb } from '../../kern/begriffe/aufloesung';
  import type { Begriff, Fundstelle } from '../../kern/vertrag';
  import { T } from '../../texte/huelle';
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import Dialog from '../bausteine/Dialog.svelte';
  import Fundstellen from '../bausteine/Fundstellen.svelte';
  import { begriffeFiltern, mappeAnzeige, namensvettern, variantenLesen } from '../logik/begriffe';
  import { dialogBeantworten, dialogSchliessen, type BegriffModus } from '../zustand/dialoge.svelte';
  import { melden } from '../zustand/meldungen.svelte';
  import { begriffeDienst } from '../dienste/begriffe.svelte';

  let { modus, name, mappe, vonSeite }: { modus: BegriffModus; name: string; mappe: string; vonSeite: boolean } = $props();

  // Der Dialog lebt je Öffnen neu (`{#key}` in der Wurzel): Modus, Name und Mappe bleiben fest.
  const start = untrack(() => ({ modus, name, mappe, vonSeite }));
  const dienst = begriffeDienst;
  const vorhanden = dienst.liste();
  const alt = vorhanden.find((b) => gleicherBegriff(b, { name: start.name, mappe: start.mappe }));
  const kennung = { name: start.name, mappe: alt?.mappe ?? start.mappe };

  let neuerName = $state(start.name);
  let ziel = $state(start.modus === 'umlenken' ? (alt?.ziel ?? '') : '');
  let varianten = $state('');
  let beschreibung = $state('');
  let nach = $state<Begriff | null>(null);
  let filter = $state('');
  let fehler = $state('');
  let beschaeftigt = $state(false);
  /** "Gilt für": leer ist der ganze Bereich. */
  let giltFuer = $state(start.mappe);
  /** Die Mappe in der Mitte der Wahl: Vorwahl oder die zuletzt aus "Andere Mappe" gewählte. */
  let mittelMappe = $state(start.mappe);
  let mappenOffen = $state(false);
  let mappenFilter = $state('');

  const mitGiltFuer = $derived(modus === 'anlegen' || modus === 'mappe');

  const titel = $derived(
    modus === 'anlegen' ? T.begriffe.dialog.anlegen
      : modus === 'umbenennen' ? T.begriffe.dialog.umbenennen(name)
        : modus === 'umlenken' ? T.begriffe.dialog.umlenken(name)
          : modus === 'mappe' ? T.begriffe.dialog.mappe(name)
            : T.begriffe.dialog.zusammenlegen(name),
  );

  function pfadOhneEndung(pfad: string): string {
    return pfad.slice(0, pfad.length - endung(pfad).length);
  }

  function mappeName(m: string): string {
    return m ? mappeAnzeige(m, (pfad) => arbeitsbereich.knoten(pfad)?.titel) : T.begriffe.ganzerBereich;
  }

  /** Seiten passend zum Zielfeld (nicht bei Adressen und Weiterleitungen). */
  const seiten = $derived.by(() => {
    const z = ziel.trim();
    if (!z || z.startsWith('->') || /^[a-z][a-z0-9+.-]*:/i.test(z)) return [];
    return arbeitsbereich.seitenNachTitel(z.split('#')[0], 6).filter((t) => pfadOhneEndung(t.pfad) !== z);
  });

  /** Mappen zur Auswahl in "Andere Mappe", gefiltert nach Titel und Pfad. */
  const mappen = $derived.by(() => {
    const f = mappenFilter.trim().toLowerCase();
    const alle = dienst.mappen();
    return f ? alle.filter((m) => m.toLowerCase().includes(f) || mappeName(m).toLowerCase().includes(f)) : alle;
  });

  /** Namen und Varianten der anderen Begriffe in derselben Mappe: Dort darf kein Name doppelt stehen. */
  function belegt(n: string, m: string): boolean {
    const s = n.trim().toLowerCase();
    return vorhanden.some((b) => !(alt && b === alt) && mappeSchluessel(b.mappe) === mappeSchluessel(m)
      && [b.name, ...b.varianten].some((x) => x.toLowerCase() === s));
  }

  function nameFehler(n: string, m: string): string {
    if (!n.trim()) return T.begriffe.dialog.nameFehlt;
    if (belegt(n, m)) return m ? T.begriffe.dialog.mappeVergeben(mappeName(m)) : T.begriffe.dialog.nameVergeben;
    return '';
  }

  /** Mappe, in der der Name geprüft wird: beim Anlegen und Verschieben die gewählte, sonst die des Begriffs. */
  const pruefMappe = $derived(mitGiltFuer ? giltFuer : kennung.mappe);

  const vettern = $derived(modus === 'anlegen' ? namensvettern(vorhanden, neuerName, giltFuer).map(mappeName) : []);

  /** Ziele zum Zusammenlegen: nur Begriffe, die von der Mappe des Begriffs aus gelten. */
  const kette = new Set(mappenKetteAb(kennung.mappe).map(mappeSchluessel));
  const andere = $derived(begriffeFiltern(vorhanden.filter((b) => b !== alt && kette.has(mappeSchluessel(b.mappe))), filter));

  const vorschau = $derived.by((): Fundstelle[] => {
    if (modus === 'umbenennen') return neuerName.trim() && neuerName.trim() !== name && !nameFehler(neuerName, pruefMappe) ? dienst.folgenUmbenennen(kennung, neuerName.trim()) : [];
    if (modus === 'zusammenlegen') return nach ? dienst.verwendungen(kennung) : [];
    if (modus === 'mappe') return mappeSchluessel(giltFuer) !== mappeSchluessel(kennung.mappe) ? dienst.folgenMappeAendern(kennung, giltFuer) : [];
    return [];
  });

  const zeigtVorschau = $derived(
    (modus === 'umbenennen' && !!neuerName.trim() && neuerName.trim() !== name) || (modus === 'zusammenlegen' && !!nach)
      || (modus === 'mappe' && mappeSchluessel(giltFuer) !== mappeSchluessel(kennung.mappe)),
  );

  const knopf = $derived(
    modus === 'anlegen' ? T.begriffe.dialog.knopfAnlegen
      : modus === 'umbenennen' ? T.begriffe.dialog.knopfUmbenennen
        : modus === 'umlenken' ? T.begriffe.dialog.knopfUmlenken
          : modus === 'mappe' ? T.begriffe.dialog.knopfMappe
            : T.begriffe.dialog.knopfZusammenlegen,
  );

  const bereit = $derived(
    modus === 'anlegen' ? !nameFehler(neuerName, giltFuer) && !!ziel.trim()
      : modus === 'umbenennen' ? !nameFehler(neuerName, pruefMappe) && neuerName.trim() !== name
        : modus === 'umlenken' ? !!ziel.trim() && ziel.trim() !== alt?.ziel
          : modus === 'mappe' ? mappeSchluessel(giltFuer) !== mappeSchluessel(kennung.mappe) && !nameFehler(name, giltFuer)
            : !!nach,
  );

  function waehlen(m: string): void {
    giltFuer = m;
    if (m) mittelMappe = m;
    mappenOffen = false;
    fehler = '';
  }

  /** Verständliche Ursache; beim Umbenennen meldet `konflikt` nur Seiten, die außerhalb geändert wurden. */
  function fehlerVon(art: FehlerArt): string {
    if (art === 'existiert_schon') return pruefMappe ? T.begriffe.dialog.mappeVergeben(mappeName(pruefMappe)) : T.begriffe.dialog.nameVergeben;
    if (art === 'ungueltiger_name') return T.begriffe.dialog.fehlerUngueltig;
    return T.begriffe.dialog.fehler;
  }

  async function ausfuehren(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    if (beschaeftigt) return;
    fehler = modus === 'anlegen' || modus === 'umbenennen' ? nameFehler(neuerName, pruefMappe) : modus === 'mappe' ? nameFehler(name, giltFuer) : '';
    if (!fehler && (modus === 'anlegen' || modus === 'umlenken') && !ziel.trim()) fehler = T.begriffe.dialog.zielFehlt;
    if (fehler || !bereit) return;
    beschaeftigt = true;
    try {
      const n = neuerName.trim();
      const begriff: Begriff = { name: n, ziel: ziel.trim(), varianten: variantenLesen(varianten), beschreibung: beschreibung.trim(), mappe: giltFuer };
      const erg =
        modus === 'anlegen' ? await dienst.anlegen(begriff)
          : modus === 'umbenennen' ? await dienst.umbenennen(kennung, n)
            : modus === 'umlenken' ? await dienst.umlenken(kennung, ziel.trim())
              : modus === 'mappe' ? await dienst.mappeAendern(kennung, giltFuer)
                : await dienst.zusammenlegen(kennung, nach ?? kennung);
      if (!erg.ok && !(modus === 'umbenennen' && erg.fehler.art === 'konflikt')) {
        fehler = fehlerVon(erg.fehler.art);
        return;
      }
      if (!erg.ok) melden(T.begriffe.dialog.teilweise, 'info');
      else melden(modus === 'anlegen' ? T.begriffe.angelegt(n) : T.begriffe.geaendert(modus === 'zusammenlegen' ? (nach?.name ?? name) : modus === 'umbenennen' ? n : name), 'erfolg');
      dialogBeantworten();
    } finally {
      beschaeftigt = false;
    }
  }
</script>

<Dialog {titel} onschliessen={dialogSchliessen} breite="mittel">
  <form id="begriff-form" class="form" onsubmit={ausfuehren}>
    {#if modus === 'anlegen' || modus === 'umbenennen'}
      <label class="feld">
        <span class="beschriftung">{modus === 'anlegen' ? T.begriffe.dialog.name : T.begriffe.dialog.neuerName}</span>
        <input use:tastatur={'name'} class="kt-eingabe" bind:value={neuerName} data-anfang="ja" spellcheck="false" oninput={() => (fehler = '')} />
      </label>
    {/if}

    {#if mitGiltFuer}
      <div class="feld">
        <span class="beschriftung" id="begriff-gilt">{T.begriffe.dialog.giltFuer}</span>
        <div class="wahl" role="radiogroup" aria-labelledby="begriff-gilt">
          <button type="button" role="radio" aria-checked={giltFuer === ''} class:an={giltFuer === ''} onclick={() => waehlen('')}
            data-anfang={modus === 'mappe' ? 'ja' : undefined}>
            <i class="fa-solid fa-layer-group" aria-hidden="true"></i>{T.begriffe.ganzerBereich}
          </button>
          {#if mittelMappe}
            <button type="button" role="radio" aria-checked={giltFuer !== ''} class:an={giltFuer !== ''} onclick={() => waehlen(mittelMappe)}>
              <i class="fa-regular fa-folder" aria-hidden="true"></i><span class="mappenname">{mappeName(mittelMappe)}</span>
            </button>
          {/if}
          <button type="button" class="andere" aria-expanded={mappenOffen} title={T.begriffe.dialog.andereMappe} aria-label={T.begriffe.dialog.andereMappe}
            onclick={() => (mappenOffen = !mappenOffen)}>
            <i class="fa-solid fa-ellipsis" aria-hidden="true"></i><span class="lang">{T.begriffe.dialog.andereMappe}</span>
          </button>
        </div>
        {#if mappenOffen}
          <input use:tastatur={'suche'} class="kt-eingabe" type="search" bind:value={mappenFilter} placeholder={T.begriffe.dialog.mappeSuchen}
            aria-label={T.begriffe.dialog.mappeSuchen} />
          <ul class="vorschlaege" role="listbox" aria-label={T.begriffe.dialog.mappeWaehlen}>
            {#each mappen as m (m)}
              <li>
                <MenueEintrag klasse={{ gewaehlt: giltFuer === m }} symbol="fa-regular fa-folder" titel={mappeName(m)} role="option"
                  aria-selected={giltFuer === m} onclick={() => waehlen(m)} />
              </li>
            {:else}
              <li class="keine">{T.begriffe.keineTreffer}</li>
            {/each}
          </ul>
        {/if}
        <span class="hilfe">
          {#if giltFuer}
            {T.begriffe.dialog.giltMappeText(mappeName(giltFuer))}{#if start.vonSeite && modus === 'anlegen' && giltFuer === start.mappe}{' '}{T.begriffe.dialog.vorgewaehlt}{/if}
          {:else}
            {T.begriffe.dialog.giltBereichText}
          {/if}
        </span>
        {#if vettern.length > 0}
          <p class="hinweis"><i class="fa-solid fa-circle-info" aria-hidden="true"></i><span>{T.begriffe.dialog.auchIn(neuerName.trim(), vettern.join(', '))}</span></p>
        {/if}
      </div>
    {/if}

    {#if modus === 'anlegen' || modus === 'umlenken'}
      <label class="feld">
        <span class="beschriftung">{T.begriffe.dialog.ziel}</span>
        <input use:tastatur={'suche'} class="kt-eingabe" bind:value={ziel} placeholder={T.begriffe.dialog.zielSuchen}
          data-anfang={modus === 'umlenken' ? 'ja' : undefined} oninput={() => (fehler = '')} />
        <span class="hilfe">{T.begriffe.dialog.zielText}</span>
      </label>
      {#if seiten.length > 0}
        <ul class="vorschlaege">
          {#each seiten as s (s.pfad)}
            <li>
              <MenueEintrag symbol="fa-regular fa-file-lines" titel={s.titel} zusatz={s.ort} rechtsKlasse="ort" onclick={() => (ziel = pfadOhneEndung(s.pfad))} />
            </li>
          {/each}
        </ul>
      {/if}
    {/if}

    {#if modus === 'anlegen'}
      <label class="feld">
        <span class="beschriftung">{T.begriffe.dialog.varianten}</span>
        <input use:tastatur={'name'} class="kt-eingabe" bind:value={varianten} />
        <span class="hilfe">{T.begriffe.dialog.variantenText}</span>
      </label>
      <label class="feld">
        <span class="beschriftung">{T.begriffe.dialog.beschreibung}</span>
        <input use:tastatur={'zeile'} class="kt-eingabe" bind:value={beschreibung} />
      </label>
    {/if}

    {#if modus === 'zusammenlegen'}
      <div class="feld">
        <span class="beschriftung">{T.begriffe.dialog.nach}</span>
        <input use:tastatur={'suche'} class="kt-eingabe" type="search" bind:value={filter} placeholder={T.begriffe.dialog.nachSuchen} aria-label={T.begriffe.suche} data-anfang="filter" />
        <span class="hilfe">{T.begriffe.dialog.nachText}</span>
      </div>
      <ul class="vorschlaege" role="listbox" aria-label={T.begriffe.dialog.nach}>
        {#each andere as b (`${b.mappe}\u0000${b.name}`)}
          <li>
            <MenueEintrag klasse={{ gewaehlt: nach === b }} symbol="fa-solid fa-book-bookmark" titel={b.name}
              zusatz={b.mappe ? `${mappeName(b.mappe)} · ${b.ziel}` : b.ziel} rechtsKlasse="ort"
              role="option" aria-selected={nach === b} onclick={() => (nach = b)} />
          </li>
        {:else}
          <li class="keine">{T.begriffe.keineTreffer}</li>
        {/each}
      </ul>
    {/if}

    {#if zeigtVorschau}
      {#if vorschau.length > 0}
        <Fundstellen stellen={vorschau}
          titel={modus === 'zusammenlegen' && nach ? T.begriffe.dialog.stellenNach(nach.name) : modus === 'mappe' ? T.begriffe.dialog.mappeStellen : T.begriffe.dialog.stellen} />
      {:else}
        <p class="hilfe">{modus === 'mappe' ? T.begriffe.dialog.mappeKeineStellen : T.begriffe.dialog.keineStellen}</p>
      {/if}
    {/if}

    {#if fehler}<p class="fehler" role="alert">{fehler}</p>{/if}
  </form>

  {#snippet fuss()}
    <button class="kt-knopf" type="button" onclick={dialogSchliessen}>{T.dialog.abbrechen}</button>
    <button class="kt-knopf primaer" type="submit" form="begriff-form" disabled={!bereit || beschaeftigt}>{knopf}</button>
  {/snippet}
</Dialog>

<style>
  .form { display: flex; flex-direction: column; gap: var(--kt-abstand-3); }
  .feld { display: flex; flex-direction: column; gap: var(--kt-abstand-1); }
  .beschriftung { font-size: 0.85rem; font-weight: 500; }
  .hilfe { color: var(--kt-text-gedimmt); font-size: 0.8rem; }
  .fehler { margin: 0; color: var(--kt-gefahr); font-size: 0.85rem; }
  .vorschlaege { list-style: none; margin: calc(-1 * var(--kt-abstand-2)) 0 0; padding: 0; max-height: 12rem; overflow-y: auto; }
  .feld .vorschlaege { margin: 0; }
  /* Einträge aus dem Baustein: Titel und Ziel brechen um, nichts wird gekürzt. */
  .vorschlaege :global(.kt-menue-eintrag) { min-height: max(var(--kt-zeile), var(--kt-tippziel)); padding: 0 var(--kt-abstand-2); }
  .vorschlaege :global(.kt-menue-eintrag.gewaehlt) { background: var(--kt-flaeche-aktiv); font-weight: 600; }
  .vorschlaege :global(.ort) { overflow-wrap: anywhere; }
  .keine { padding: var(--kt-abstand-2); color: var(--kt-text-gedimmt); font-size: 0.85rem; }

  /* "Gilt für" als Wahl aus drei Feldern wie im Entwurf Begriffe 01: Fläche und Schrift zeigen die Wahl. */
  .wahl {
    display: flex;
    width: max-content;
    max-width: 100%;
    border: 1px solid var(--kt-linie-stark);
    border-radius: 4px;
    overflow: hidden;
  }
  .wahl button {
    display: inline-flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    min-width: 0;
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: 0 var(--kt-abstand-3);
    border: 0;
    border-right: 1px solid var(--kt-linie-stark);
    background: transparent;
    color: var(--kt-text-leiste);
    text-align: left;
  }
  .wahl button:last-child { border-right: 0; }
  .wahl button i { width: 0.9rem; text-align: center; }
  .wahl button.an { background: var(--kt-text); color: var(--kt-flaeche-inhalt); font-weight: 500; }
  .wahl button:not(.an):hover, .wahl button:not(.an):focus-visible, .wahl button[aria-expanded='true'] { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .mappenname { min-width: 0; overflow-wrap: anywhere; }
  @media (max-width: 48rem) {
    .wahl .andere .lang { display: none; }
  }
  .hinweis {
    display: flex;
    gap: var(--kt-abstand-2);
    align-items: flex-start;
    margin: var(--kt-abstand-1) 0 0;
    padding: var(--kt-abstand-2);
    border-radius: 3px;
    background: var(--kt-flaeche-leiste);
    font-size: 0.85rem;
  }
  .hinweis i { flex: none; margin-top: 0.2rem; color: var(--kt-symbol); }
  .hinweis span { min-width: 0; overflow-wrap: anywhere; }
</style>
