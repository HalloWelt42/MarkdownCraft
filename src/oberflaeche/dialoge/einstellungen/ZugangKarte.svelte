<!--
  Karte "Zugang für andere Programme" im Tab Anbindungen: Adressen für Programme (API und MCP), Schlüssel
  anlegen (Name, Rechte, Bereiche), den Wert zeigen, umbenennen, nach Folgenvorschau widerrufen, und die letzten
  Zugriffe. Den Wert eines neuen Schlüssels hält `neueSchluessel`: Er bleibt stehen, bis er kopiert ist oder
  mit "Fertig" weggeht; Hilfe und Rückfragen legen sich über die Einstellungen, statt die Karte neu aufzubauen. Die
  Lampe im Kopf zeigt den Stand; gesperrt steht darunter die Meldung des Dienstes.
-->
<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { RECHTE, SCHLUESSEL_KOPF, ZUGANG_HILFE, zugaenge, type Recht, type Schluessel, type Zugriff } from '../../../kern/zugaenge.svelte';
  import { tastatur } from '../../../kern/tastaturart';
  import { ANBINDUNG_TEXTE } from '../../../texte/kern';
  import Schalter from '../../bausteine/Schalter.svelte';
  import ZustandsLampe from '../../bausteine/ZustandsLampe.svelte';
  import { hilfeOeffnen } from '../../hilfe/zustand.svelte';
  import { bestaetigenDarueber } from '../../zustand/dialoge.svelte';
  import { melden } from '../../zustand/meldungen.svelte';
  import { pruefZeit, ZUGANG_LAMPE } from './anbindungen';
  import { neueSchluessel, type NeuerSchluessel } from './neueSchluessel.svelte';

  const T = ANBINDUNG_TEXTE.zugang;

  onMount(() => void zugaenge.laden());
  onDestroy(() => neueSchluessel.karteZu());

  // ---- Anlegen ----
  let formular = $state(false);
  let name = $state('');
  let rechte = $state<Recht[]>(['lesen', 'suchen']);
  let alle = $state(true);
  let gewaehlt = $state<string[]>([]);
  let sendet = $state(false);
  // Fokus von Hand: autofocus greift nur, solange nichts anderes den Fokus hat, hier aber hält ihn die gedrückte Taste.
  let nameFeld = $state<HTMLInputElement>();
  let neuKnopf = $state<HTMLButtonElement>();
  let hilfeKnopf = $state<HTMLButtonElement>();
  /** "Kopieren" je neuem Schlüssel, für den Fokus nach dem Anlegen und nach "Fertig"; `bind:this` braucht `$state`. */
  const kopierenKnoepfe = $state<Record<string, HTMLButtonElement>>({});

  const fehlt = $derived(
    !name.trim() ? T.nameFehlt : rechte.length === 0 ? T.rechtFehlt : !alle && gewaehlt.length === 0 ? T.bereichFehlt : null,
  );
  const bereit = $derived(zugaenge.stand === 'bereit');

  async function formularOeffnen(): Promise<void> {
    name = '';
    rechte = ['lesen', 'suchen'];
    alle = true;
    gewaehlt = [];
    formular = true;
    await tick();
    nameFeld?.focus();
  }

  function umschalten<A>(liste: A[], wert: A, an: boolean): A[] {
    return an ? [...liste.filter((x) => x !== wert), wert] : liste.filter((x) => x !== wert);
  }

  async function anlegen(): Promise<void> {
    if (fehlt || sendet) return;
    sendet = true;
    try {
      const reihenfolge = RECHTE.filter((r) => rechte.includes(r));
      const ergebnis = await zugaenge.anlegen(name.trim(), reihenfolge, alle ? null : gewaehlt);
      neueSchluessel.zeigen(ergebnis.schluessel.id, ergebnis.schluessel.name, ergebnis.wert);
      formular = false;
      await tick();
      kopierenKnoepfe[ergebnis.schluessel.id]?.focus();
    } catch (fehler) {
      melden(fehler instanceof Error ? fehler.message : T.fehler.anlegen, 'fehler');
    } finally {
      sendet = false;
    }
  }

  /**
   * Ist die Taste mit dem Fokus weg (ihr Kasten oder ihre Zeile), bleibt er in der Karte, statt aus den Einstellungen zu
   * fallen: sonst wirken Esc und Tab nicht mehr im Dialog. Zuerst der nächste neue Wert, dann "Neuer Schlüssel".
   */
  function fokusHalten(): void {
    if (document.activeElement && document.activeElement !== document.body) return;
    const naechster = neueSchluessel.liste[0];
    const ziel = (naechster && kopierenKnoepfe[naechster.id]) || (neuKnopf && !neuKnopf.disabled ? neuKnopf : hilfeKnopf);
    ziel?.focus();
  }

  async function fertig(n: NeuerSchluessel): Promise<void> {
    neueSchluessel.fertig(n.id);
    await tick();
    fokusHalten();
  }

  async function kopieren(n: NeuerSchluessel): Promise<void> {
    try {
      await navigator.clipboard.writeText(n.wert);
      neueSchluessel.kopiert(n.id);
      melden(T.kopiert, 'erfolg');
    } catch {
      melden(T.kopierenFehler, 'fehler');
    }
  }

  // ---- Umbenennen ----
  let umbenennenId = $state<string | null>(null);
  let neuerName = $state('');
  let umbenennenFeld = $state<HTMLInputElement>();

  async function umbenennenBeginnen(s: Schluessel): Promise<void> {
    umbenennenId = s.id;
    neuerName = s.name;
    await tick();
    umbenennenFeld?.focus();
    umbenennenFeld?.select();
  }

  async function umbenennenSpeichern(s: Schluessel): Promise<void> {
    const ziel = neuerName.trim();
    if (!ziel || ziel === s.name) {
      umbenennenId = null;
      return;
    }
    try {
      await zugaenge.umbenennen(s.id, ziel);
      umbenennenId = null;
    } catch (fehler) {
      melden(fehler instanceof Error ? fehler.message : T.fehler.umbenennen, 'fehler');
    }
  }

  function umbenennenTaste(e: KeyboardEvent, s: Schluessel): void {
    if (e.key === 'Enter') {
      e.preventDefault();
      void umbenennenSpeichern(s);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      umbenennenId = null;
    }
  }

  // ---- Widerrufen: Folgenvorschau, dann ausdrücklich bestätigen ----
  function rechteText(s: Schluessel): string {
    return s.rechte.map((r) => T.recht[r]).join(', ');
  }

  function bereicheText(s: Schluessel): string {
    if (!s.bereiche) return T.alleBereiche;
    return s.bereiche.map((id) => zugaenge.bereich(id)?.name ?? T.unbekannterBereich).join(', ');
  }

  /** Die Rückfrage liegt über den Einstellungen: Die Karte bleibt darunter stehen, samt neuem Wert. */
  async function widerrufen(s: Schluessel): Promise<void> {
    const ja = await bestaetigenDarueber({
      titel: T.frage(s.name),
      text: T.folge,
      knopf: T.widerrufen,
      gefahr: true,
      angaben: [
        { name: T.angaben.name, wert: s.name },
        { name: T.angaben.anfang, wert: s.anfang },
        { name: T.angaben.rechte, wert: rechteText(s) },
        { name: T.angaben.bereiche, wert: bereicheText(s) },
        { name: T.angaben.zuletzt, wert: pruefZeit(s.zuletzt) ?? T.nieBenutzt },
      ],
    });
    if (!ja) return;
    try {
      await zugaenge.widerrufen(s.id);
      // Den Wert eines widerrufenen Schlüssels braucht kein Programm mehr.
      neueSchluessel.fertig(s.id);
      melden(T.widerrufenErledigt(s.name), 'erfolg');
      // Die Zeile verliert ihre Tasten.
      await tick();
      fokusHalten();
    } catch (fehler) {
      melden(fehler instanceof Error ? fehler.message : T.fehler.widerrufen, 'fehler');
    }
  }

  function zugriffText(z: Zugriff): string {
    return T.vorgang[z.vorgang] ?? z.vorgang;
  }
</script>

<article class="karte" aria-labelledby="zugang-titel">
  <div class="kopf">
    <i class="symbol fa-solid fa-key" aria-hidden="true"></i>
    <div class="name">
      <span class="titel" id="zugang-titel">{T.titel}</span>
      <span class="zweck">{T.zweck}</span>
    </div>
    {#if zugaenge.stand !== 'unbekannt'}<ZustandsLampe farbe={ZUGANG_LAMPE[zugaenge.stand]} text={T.lampe[zugaenge.stand]} />{/if}
    <button class="kt-knopf flach" bind:this={hilfeKnopf} onclick={() => hilfeOeffnen(ZUGANG_HILFE.datei, ZUGANG_HILFE.anker)}>
      <i class="fa-solid fa-circle-question" aria-hidden="true"></i>{T.hilfe}
    </button>
    <button class="kt-knopf" bind:this={neuKnopf} disabled={!bereit || formular} onclick={formularOeffnen}>
      <i class="fa-solid fa-plus" aria-hidden="true"></i>{T.neu}
    </button>
  </div>

  {#if zugaenge.stand === 'unbekannt'}
    <p class="hinweis"><i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i><span>{T.laedt}</span></p>
  {:else if zugaenge.stand === 'getrennt'}
    <p class="hinweis">{T.getrennt}</p>
  {:else if zugaenge.stand === 'gesperrt'}
    <!-- Die Meldung des Dienstes sagt, was los ist und wo die Datei liegt. -->
    <p class="meldung" role="status">{zugaenge.meldung ?? T.gesperrt}</p>
  {:else if bereit}
    {#if zugaenge.adresse}
      <dl class="angaben">
        <dt>{T.api}</dt>
        <dd class="adresse">{zugaenge.adresse}/programme</dd>
        <dt>{T.mcp}</dt>
        <dd class="adresse">{zugaenge.adresse}/mcp</dd>
      </dl>
    {/if}

    {#if formular}
      <form class="formular" onsubmit={(e) => { e.preventDefault(); void anlegen(); }}>
        <label class="feld">
          <span class="etikett">{T.name}</span>
          <input use:tastatur={'name'} class="kt-eingabe" bind:this={nameFeld} bind:value={name} placeholder={T.namePlatzhalter} maxlength="80" />
        </label>
        <fieldset>
          <legend class="etikett">{T.rechte}</legend>
          {#each RECHTE as r (r)}
            <div class="wahl">
              <div class="wahl-text"><span>{T.recht[r]}</span><span class="klein">{T.rechtText[r]}</span></div>
              <Schalter an={rechte.includes(r)} beschriftung={T.recht[r]} onwechsel={(an) => (rechte = umschalten(rechte, r, an))} />
            </div>
          {/each}
        </fieldset>
        <fieldset>
          <legend class="etikett">{T.bereiche}</legend>
          <div class="wahl">
            <div class="wahl-text"><span>{T.alleBereiche}</span><span class="klein">{T.alleBereicheText}</span></div>
            <Schalter an={alle} beschriftung={T.alleBereiche} onwechsel={(an) => (alle = an)} />
          </div>
          {#if !alle}
            {#each zugaenge.bereiche as b (b.id)}
              <div class="wahl">
                <div class="wahl-text"><span>{b.name}</span><span class="klein">{b.speicher}</span></div>
                <Schalter an={gewaehlt.includes(b.id)} beschriftung={b.name} onwechsel={(an) => (gewaehlt = umschalten(gewaehlt, b.id, an))} />
              </div>
            {:else}
              <p class="klein">{T.keineBereiche}</p>
            {/each}
          {/if}
        </fieldset>
        {#if fehlt}<p class="klein" role="status">{fehlt}</p>{/if}
        <div class="aktionen">
          <button type="button" class="kt-knopf flach" onclick={() => (formular = false)}>{T.abbrechen}</button>
          <button type="submit" class="kt-knopf primaer" disabled={!!fehlt || sendet}>
            <i class="fa-solid fa-key" aria-hidden="true"></i>{T.anlegen}
          </button>
        </div>
      </form>
    {/if}
  {/if}

  <!-- Auch ohne Verbindung zum Dienst: Ein Wert, der noch nicht kopiert ist, bleibt sichtbar. -->
  {#each neueSchluessel.liste as n (n.id)}
    <div class="neu" role="status">
      <span class="titel">{T.wertTitel}</span>
      <span class="klein">{n.name}</span>
      <code class="wert">{n.wert}</code>
      <p class="klein">{T.wertHinweis} <code>{SCHLUESSEL_KOPF}</code></p>
      <div class="aktionen">
        <button class="kt-knopf flach" onclick={() => void fertig(n)}>{T.fertig}</button>
        <button class="kt-knopf primaer" bind:this={kopierenKnoepfe[n.id]} onclick={() => void kopieren(n)}>
          <i class="fa-regular fa-copy" aria-hidden="true"></i>{T.kopieren}
        </button>
      </div>
    </div>
  {/each}

  {#if bereit}
    <ul class="liste">
      {#each zugaenge.liste as s (s.id)}
        <li class="schluessel" class:widerrufen={!!s.widerrufen}>
          <div class="zeile">
            {#if umbenennenId === s.id}
              <input use:tastatur={'name'} class="kt-eingabe umbenennen" bind:this={umbenennenFeld} bind:value={neuerName} maxlength="80" aria-label={T.name}
                onkeydown={(e) => umbenennenTaste(e, s)} />
              <button class="kt-knopf flach" onclick={() => (umbenennenId = null)}>{T.abbrechen}</button>
              <button class="kt-knopf" onclick={() => void umbenennenSpeichern(s)} disabled={!neuerName.trim()}>{T.speichern}</button>
            {:else}
              <span class="schluessel-name">{s.name}</span>
              <code class="anfang">{s.anfang}</code>
              {#if !s.widerrufen}
                <button class="kt-knopf flach" onclick={() => umbenennenBeginnen(s)}>{T.umbenennen}</button>
                <button class="kt-knopf flach gefahr-text" onclick={() => void widerrufen(s)}>{T.widerrufen}</button>
              {/if}
            {/if}
          </div>
          <div class="klein">{rechteText(s)} · {bereicheText(s)}</div>
          <div class="klein">
            {#if s.widerrufen}{T.widerrufenAm(pruefZeit(s.widerrufen) ?? '')} · {/if}{T.angelegt(pruefZeit(s.angelegt) ?? '')} ·
            {s.zuletzt ? T.nutzung(s.zugriffe, pruefZeit(s.zuletzt) ?? '') : T.nieBenutzt}
          </div>
        </li>
      {:else}
        {#if neueSchluessel.liste.length === 0}<li class="klein leer">{T.keine}</li>{/if}
      {/each}
    </ul>

    {#if zugaenge.liste.length > 0}
      <details class="protokoll">
        <summary>{T.protokoll}</summary>
        {#if zugaenge.protokoll.length === 0}
          <p class="klein">{T.protokollLeer}</p>
        {:else}
          <ul>
            {#each zugaenge.protokoll as z, i (i)}
              <li class="klein" class:abgewiesen={z.status >= 400}>
                <span>{pruefZeit(z.zeit)}</span>
                <span>{z.name ?? T.unbekannterSchluessel}</span>
                <span>{zugriffText(z)}{z.status >= 400 ? ` (${z.status})` : ''}</span>
                {#if z.pfad}<code>{z.pfad}</code>{/if}
              </li>
            {/each}
          </ul>
        {/if}
      </details>
    {/if}
  {/if}
</article>

<style>
  .karte {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-2);
    padding: var(--kt-abstand-3) 0;
    border-bottom: 1px solid var(--kt-linie);
  }
  .kopf {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--kt-abstand-2) var(--kt-abstand-3);
  }
  .symbol { width: 1.25rem; text-align: center; color: var(--kt-symbol); }
  .name {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    flex: 1 1 12rem;
    min-width: 0;
  }
  .titel { font-weight: 500; }
  .zweck, .klein, .angaben, .hinweis { color: var(--kt-text-gedimmt); font-size: 0.85rem; }
  .angaben, .hinweis, .meldung, .formular, .neu, .liste, .protokoll { margin-left: calc(1.25rem + var(--kt-abstand-3)); }
  /* Die Meldung nennt den Pfad der Schlüsseldatei: lange Pfade brechen um, statt überzustehen. */
  .meldung { margin-top: 0; margin-bottom: 0; font-size: 0.85rem; overflow-wrap: anywhere; }
  .hinweis { display: flex; align-items: baseline; gap: var(--kt-abstand-2); margin-top: 0; margin-bottom: 0; }
  .angaben {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--kt-abstand-1) var(--kt-abstand-3);
    margin-top: 0;
    margin-bottom: 0;
  }
  .angaben dd { margin: 0; min-width: 0; }
  .adresse, .wert, .anfang, code { font-family: var(--kt-schrift-code); overflow-wrap: anywhere; }
  .formular, .neu {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-2);
    padding: var(--kt-abstand-3);
    border-radius: 4px;
    background: var(--kt-flaeche-hover);
  }
  .feld { display: flex; flex-direction: column; gap: var(--kt-abstand-1); }
  .etikett { font-size: 0.85rem; font-weight: 500; }
  fieldset { display: flex; flex-direction: column; gap: var(--kt-abstand-1); margin: 0; padding: 0; border: 0; min-width: 0; }
  legend { padding: 0; margin-bottom: var(--kt-abstand-1); }
  .wahl { display: flex; align-items: center; justify-content: space-between; gap: var(--kt-abstand-3); min-height: var(--kt-knopf); }
  .wahl-text { display: flex; flex-direction: column; min-width: 0; }
  .aktionen { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--kt-abstand-2); }
  .wert {
    display: block;
    padding: var(--kt-abstand-2);
    border-radius: 4px;
    background: var(--kt-flaeche-inhalt);
    user-select: all;
  }
  .neu p { margin: 0; }
  .liste { display: flex; flex-direction: column; margin-top: 0; margin-bottom: 0; padding: 0; list-style: none; }
  .schluessel { display: flex; flex-direction: column; gap: 0.1rem; padding: var(--kt-abstand-2) 0; border-top: 1px solid var(--kt-linie); }
  .schluessel:first-child { border-top: 0; }
  .schluessel.widerrufen .schluessel-name, .schluessel.widerrufen .anfang { color: var(--kt-text-gedimmt); text-decoration: line-through; }
  .zeile { display: flex; flex-wrap: wrap; align-items: center; gap: var(--kt-abstand-1) var(--kt-abstand-2); }
  .schluessel-name { font-weight: 500; overflow-wrap: anywhere; }
  .anfang { color: var(--kt-text-gedimmt); font-size: 0.85rem; flex: 1 1 auto; }
  .umbenennen { flex: 1 1 12rem; width: auto; }
  .gefahr-text { color: var(--kt-gefahr); }
  .leer { padding: var(--kt-abstand-1) 0; }
  .protokoll summary { cursor: pointer; font-size: 0.85rem; color: var(--kt-text-gedimmt); }
  .protokoll ul { display: flex; flex-direction: column; gap: var(--kt-abstand-1); margin: var(--kt-abstand-2) 0 0; padding: 0; list-style: none; }
  .protokoll li { display: flex; flex-wrap: wrap; gap: 0 var(--kt-abstand-2); }
  .protokoll li.abgewiesen span:nth-child(3) { color: var(--kt-gefahr); }
</style>
