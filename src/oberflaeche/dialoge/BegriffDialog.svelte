<!--
  Begriff anlegen, umbenennen, umlenken oder zusammenlegen. Das Ziel wählt man aus den Seiten
  (Suche) oder tippt eine Adresse bzw. `-> Begriff`; vor jeder Änderung zeigt der Dialog die Stellen, die sich ändern.
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { untrack } from 'svelte';
  import type { FehlerArt } from '../../ablage/schnittstelle';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { endung } from '../../kern/pfade';
  import type { Begriff, Fundstelle } from '../../kern/vertrag';
  import { T } from '../../texte/huelle';
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import Dialog from '../bausteine/Dialog.svelte';
  import Fundstellen from '../bausteine/Fundstellen.svelte';
  import { begriffeFiltern, variantenLesen } from '../logik/begriffe';
  import { dialogBeantworten, dialogSchliessen, type BegriffModus } from '../zustand/dialoge.svelte';
  import { melden } from '../zustand/meldungen.svelte';
  import { begriffeDienst } from '../dienste/begriffe.svelte';

  let { modus, name }: { modus: BegriffModus; name: string } = $props();

  // Der Dialog lebt je Öffnen neu (`{#key}` in der Wurzel): Modus und Name bleiben fest.
  const start = untrack(() => ({ modus, name }));
  const dienst = begriffeDienst;
  const vorhanden = dienst.liste();
  const alt = vorhanden.find((b) => b.name === name);

  let neuerName = $state(start.name);
  let ziel = $state(start.modus === 'umlenken' ? (alt?.ziel ?? '') : '');
  let varianten = $state('');
  let beschreibung = $state('');
  let nach = $state<string | null>(null);
  let filter = $state('');
  let fehler = $state('');
  let beschaeftigt = $state(false);

  const titel = $derived(
    modus === 'anlegen' ? T.begriffe.dialog.anlegen
      : modus === 'umbenennen' ? T.begriffe.dialog.umbenennen(name)
        : modus === 'umlenken' ? T.begriffe.dialog.umlenken(name)
          : T.begriffe.dialog.zusammenlegen(name),
  );

  function pfadOhneEndung(pfad: string): string {
    return pfad.slice(0, pfad.length - endung(pfad).length);
  }

  /** Seiten passend zum Zielfeld (nicht bei Adressen und Weiterleitungen). */
  const seiten = $derived.by(() => {
    const z = ziel.trim();
    if (!z || z.startsWith('->') || /^[a-z][a-z0-9+.-]*:/i.test(z)) return [];
    return arbeitsbereich.seitenNachTitel(z.split('#')[0], 6).filter((t) => pfadOhneEndung(t.pfad) !== z);
  });

  const namen = new Set(vorhanden.filter((b) => b.name !== name).flatMap((b) => [b.name, ...b.varianten]).map((n) => n.toLowerCase()));

  function nameFehler(n: string): string {
    if (!n.trim()) return T.begriffe.dialog.nameFehlt;
    if (namen.has(n.trim().toLowerCase())) return T.begriffe.dialog.nameVergeben;
    return '';
  }

  const andere = $derived(begriffeFiltern(vorhanden.filter((b) => b.name !== name), filter));

  const vorschau = $derived.by((): Fundstelle[] => {
    if (modus === 'umbenennen') return neuerName.trim() && neuerName.trim() !== name && !nameFehler(neuerName) ? dienst.folgenUmbenennen(name, neuerName.trim()) : [];
    if (modus === 'zusammenlegen') return nach ? dienst.verwendungen(name) : [];
    return [];
  });

  const zeigtVorschau = $derived((modus === 'umbenennen' && !!neuerName.trim() && neuerName.trim() !== name) || (modus === 'zusammenlegen' && !!nach));

  const knopf = $derived(
    modus === 'anlegen' ? T.begriffe.dialog.knopfAnlegen
      : modus === 'umbenennen' ? T.begriffe.dialog.knopfUmbenennen
        : modus === 'umlenken' ? T.begriffe.dialog.knopfUmlenken
          : T.begriffe.dialog.knopfZusammenlegen,
  );

  const bereit = $derived(
    modus === 'anlegen' ? !nameFehler(neuerName) && !!ziel.trim()
      : modus === 'umbenennen' ? !nameFehler(neuerName) && neuerName.trim() !== name
        : modus === 'umlenken' ? !!ziel.trim() && ziel.trim() !== alt?.ziel
          : !!nach,
  );

  /** Verständliche Ursache; beim Umbenennen meldet `konflikt` nur Seiten, die außerhalb geändert wurden. */
  function fehlerVon(art: FehlerArt): string {
    if (art === 'existiert_schon') return T.begriffe.dialog.nameVergeben;
    if (art === 'ungueltiger_name') return T.begriffe.dialog.fehlerUngueltig;
    return T.begriffe.dialog.fehler;
  }

  async function ausfuehren(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    if (beschaeftigt) return;
    fehler = modus === 'anlegen' || modus === 'umbenennen' ? nameFehler(neuerName) : '';
    if (!fehler && (modus === 'anlegen' || modus === 'umlenken') && !ziel.trim()) fehler = T.begriffe.dialog.zielFehlt;
    if (fehler || !bereit) return;
    beschaeftigt = true;
    try {
      const n = neuerName.trim();
      const begriff: Begriff = { name: n, ziel: ziel.trim(), varianten: variantenLesen(varianten), beschreibung: beschreibung.trim() };
      const erg =
        modus === 'anlegen' ? await dienst.anlegen(begriff)
          : modus === 'umbenennen' ? await dienst.umbenennen(name, n)
            : modus === 'umlenken' ? await dienst.umlenken(name, ziel.trim())
              : await dienst.zusammenlegen(name, nach ?? '');
      if (!erg.ok && !(modus === 'umbenennen' && erg.fehler.art === 'konflikt')) {
        fehler = fehlerVon(erg.fehler.art);
        return;
      }
      if (!erg.ok) melden(T.begriffe.dialog.teilweise, 'info');
      else melden(modus === 'anlegen' ? T.begriffe.angelegt(n) : T.begriffe.geaendert(modus === 'zusammenlegen' ? (nach ?? name) : modus === 'umbenennen' ? n : name), 'erfolg');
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
        {#each andere as b (b.name)}
          <li>
            <MenueEintrag klasse={{ gewaehlt: nach === b.name }} symbol="fa-solid fa-book-bookmark" titel={b.name} zusatz={b.ziel} rechtsKlasse="ort"
              role="option" aria-selected={nach === b.name} onclick={() => (nach = b.name)} />
          </li>
        {:else}
          <li class="keine">{T.begriffe.keineTreffer}</li>
        {/each}
      </ul>
    {/if}

    {#if zeigtVorschau}
      {#if vorschau.length > 0}
        <Fundstellen stellen={vorschau} titel={modus === 'zusammenlegen' && nach ? T.begriffe.dialog.stellenNach(nach) : T.begriffe.dialog.stellen} />
      {:else}
        <p class="hilfe">{T.begriffe.dialog.keineStellen}</p>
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
  /* Einträge aus dem Baustein: Titel und Ziel brechen um, nichts wird gekürzt. */
  .vorschlaege :global(.kt-menue-eintrag) { min-height: max(var(--kt-zeile), var(--kt-tippziel)); padding: 0 var(--kt-abstand-2); }
  .vorschlaege :global(.kt-menue-eintrag.gewaehlt) { background: var(--kt-flaeche-aktiv); font-weight: 600; }
  .vorschlaege :global(.ort) { overflow-wrap: anywhere; }
  .keine { padding: var(--kt-abstand-2); color: var(--kt-text-gedimmt); font-size: 0.85rem; }
</style>
