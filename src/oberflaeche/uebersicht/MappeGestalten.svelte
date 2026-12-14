<!--
  Mappe gestalten oder neu anlegen, nach Entwurf Übersicht 01: links die Probe, wie die Mappe im Regal
  steht, rechts Zweck, Name, Regalbrett, Etikett, Farbe, Umschlag, Symbol, das Papier für neue Handschrift und die
  Register. Neue Register entstehen beim Übernehmen als Unterordner; vorhandene stehen nur da (umbenennen und entfernen
  gehen über die Seitenleiste mit ihrer Folgenvorschau). Ins Archiv stellt eine Mappe nur weg (umkehrbar), gelöscht wird nichts.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { tastatur } from '../../kern/tastaturart';
  import { T } from '../../texte/huelle';
  import { papierMitVorlage, PAPIER_VORGABE } from '../../handschrift/papier/papier';
  import type { MappeEintrag } from '../../uebersicht/bestand';
  import {
    MAPPEN_FARBEN, MAPPEN_SYMBOLE, UMSCHLAEGE, UMSCHLAG_VORGABE, ZWECKE, ZWECK_SYMBOL, farbWert, type Umschlag as UmschlagDaten, type Zweck,
  } from '../../uebersicht/umschlag';
  import Dialog from '../bausteine/Dialog.svelte';
  import * as aktion from '../dienste/aktionen';
  import { fehlerText } from '../logik/fehler';
  import { melden } from '../zustand/meldungen.svelte';
  import { umschlaege } from './umschlaege.svelte';
  import Umschlag from './Umschlag.svelte';

  interface Props {
    /** Die Mappe; null: eine neue anlegen. */
    mappe: MappeEintrag | null;
    umschlag?: UmschlagDaten;
    /** Vorhandene Regalbretter, als Vorschläge. */
    bretter: string[];
    onschliessen: () => void;
  }

  let { mappe, umschlag, bretter, onschliessen }: Props = $props();

  // Der Dialog arbeitet auf einer Kopie; erst Übernehmen schreibt.
  const start = untrack(() => $state.snapshot(umschlag ?? UMSCHLAG_VORGABE)) as UmschlagDaten;
  let u = $state<UmschlagDaten>({ ...start, etikett: [...start.etikett] });
  let name = $state(untrack(() => mappe?.titel ?? ''));
  let klasse = $state(start.zweck === 'schule' ? (start.etikett[0] ?? '') : '');
  let lehrer = $state(start.zweck === 'schule' ? (start.etikett[1] ?? '') : '');
  let etikett = $state(start.zweck === 'schule' ? '' : start.etikett.join(', '));
  let laeuft = $state(false);
  /** Register, die schon da sind (Unterordner der Mappe), und die neuen, die beim Übernehmen entstehen. */
  const vorhanden = untrack(() => mappe?.register.map((x) => x.titel) ?? []);
  const vorschlag = (z: Zweck): string[] => (z === 'schule' && !mappe ? [...T.uebersicht.dialog.registerSchule] : []);
  let neueRegister = $state<string[]>(vorschlag(start.zweck));
  let registerFeld = $state<string | null>(null);

  const ergebnis = $derived<UmschlagDaten>({
    ...u,
    etikett: u.zweck === 'schule' ? [klasse.trim(), lehrer.trim()].filter(Boolean) : etikett.split(',').map((x) => x.trim()).filter(Boolean),
  });
  const papierIds = $derived(einstellungen.papierwahl.favoriten);

  function zweckWaehlen(z: Zweck): void {
    // Unberührte Vorschläge folgen dem Zweck; was selbst eingetragen wurde, bleibt.
    if (neueRegister.join('\n') === vorschlag(u.zweck).join('\n')) neueRegister = vorschlag(z);
    u.zweck = z;
    if (u.symbol === UMSCHLAG_VORGABE.symbol || (ZWECKE as readonly string[]).some((x) => ZWECK_SYMBOL[x as Zweck] === u.symbol)) u.symbol = ZWECK_SYMBOL[z];
  }

  function registerDazu(): void {
    const titel = (registerFeld ?? '').trim();
    registerFeld = null;
    const klein = titel.toLocaleLowerCase('de');
    if (!titel || [...vorhanden, ...neueRegister].some((x) => x.toLocaleLowerCase('de') === klein)) return;
    neueRegister = [...neueRegister, titel];
  }

  /** Legt die neuen Register in der Mappe an; ein Fehler bricht ab und wird gemeldet. */
  async function registerAnlegen(pfad: string): Promise<void> {
    const eltern = arbeitsbereich.knoten(pfad)?.id ?? pfad;
    for (const titel of neueRegister) {
      const erg = await arbeitsbereich.ordnerAnlegen(eltern, titel, 'ordner');
      if (!erg.ok) {
        melden(fehlerText(erg.fehler, 'anlegen'), 'fehler');
        return;
      }
    }
  }

  async function uebernehmen(): Promise<void> {
    const titel = name.trim();
    if (!titel) {
      melden(T.uebersicht.dialog.nameFehlt, 'fehler');
      return;
    }
    laeuft = true;
    try {
      if (!mappe) {
        const pfad = await umschlaege.anlegen(titel, ergebnis);
        if (pfad) {
          await registerAnlegen(pfad);
          onschliessen();
          await aktion.uebersichtOeffnen(pfad);
        }
        return;
      }
      if (!(await umschlaege.setzen(mappe.pfad, ergebnis))) return;
      await registerAnlegen(mappe.pfad);
      if (titel !== mappe.titel) {
        // Umbenennen ändert den Ordner und damit die Adresse; danach steht die Übersicht wieder am Anfang.
        onschliessen();
        if (await aktion.umbenennen(mappe.id, titel)) await aktion.uebersichtOeffnen();
        return;
      }
      onschliessen();
    } finally {
      laeuft = false;
    }
  }

  async function archivUmschalten(): Promise<void> {
    if (!mappe) return;
    laeuft = true;
    try {
      if (await umschlaege.setzen(mappe.pfad, { ...start, archiv: !start.archiv })) onschliessen();
    } finally {
      laeuft = false;
    }
  }
</script>

<Dialog titel={mappe ? T.uebersicht.dialog.gestalten : T.uebersicht.dialog.neu} {onschliessen} breite="breit">
  <div class="gestalten">
    <div class="probe">
      <div class="gross"><Umschlag umschlag={ergebnis} name={name.trim() || T.uebersicht.neueMappe} /></div>
      <span class="leise">{T.uebersicht.dialog.probe}</span>
    </div>
    <div class="felder">
      <h3>{T.uebersicht.dialog.zweck}</h3>
      <div class="zwecke" role="radiogroup" aria-label={T.uebersicht.dialog.zweck}>
        {#each ZWECKE as z (z)}
          <button role="radio" aria-checked={u.zweck === z} class:an={u.zweck === z} onclick={() => zweckWaehlen(z)}>
            <i class={ZWECK_SYMBOL[z]} aria-hidden="true"></i><span>{T.uebersicht.zwecke[z]}</span>
          </button>
        {/each}
      </div>
      <p class="zweck-text">{T.uebersicht.zweckTexte[u.zweck]}</p>

      <div class="paar">
        <label><h3>{T.uebersicht.dialog.name}</h3><input use:tastatur={'name'} class="feld" bind:value={name} /></label>
        <label><h3>{T.uebersicht.dialog.regal}</h3>
          <input use:tastatur={'name'} class="feld" bind:value={u.regal} list="mappen-bretter" placeholder={T.uebersicht.dialog.freiLassen} /></label>
      </div>
      <datalist id="mappen-bretter">{#each bretter as b (b)}<option value={b}></option>{/each}</datalist>
      {#if u.zweck === 'schule'}
        <div class="paar">
          <label><h3>{T.uebersicht.dialog.klasse}</h3><input use:tastatur={'name'} class="feld" bind:value={klasse} /></label>
          <label><h3>{T.uebersicht.dialog.lehrer}</h3><input use:tastatur={'name'} class="feld" bind:value={lehrer} placeholder={T.uebersicht.dialog.freiLassen} /></label>
        </div>
      {:else}
        <label><h3>{T.uebersicht.dialog.etikett}</h3><input use:tastatur={'name'} class="feld" bind:value={etikett} placeholder={T.uebersicht.dialog.freiLassen} /></label>
      {/if}

      <h3>{T.uebersicht.dialog.farbe}</h3>
      <div class="farbwahl" role="radiogroup" aria-label={T.uebersicht.dialog.farbe}>
        {#each MAPPEN_FARBEN as [id, wert] (id)}
          <button role="radio" aria-checked={u.farbe === id} aria-label={T.uebersicht.farben[id]} title={T.uebersicht.farben[id]}
            style:background={wert} onclick={() => (u.farbe = id)}>{#if u.farbe === id}<i class="fa-solid fa-check"></i>{/if}</button>
        {/each}
        <label class="eigen" title={T.uebersicht.dialog.eigeneFarbe} style:background={farbWert(u.farbe)}>
          <i class="fa-solid fa-eye-dropper" aria-hidden="true"></i>
          <input type="color" aria-label={T.uebersicht.dialog.eigeneFarbe} value={farbWert(u.farbe)} oninput={(e) => (u.farbe = e.currentTarget.value)} />
        </label>
      </div>

      <h3>{T.uebersicht.dialog.umschlag}</h3>
      <div class="umschlagwahl" role="radiogroup" aria-label={T.uebersicht.dialog.umschlag}>
        {#each UMSCHLAEGE as a (a)}
          <button role="radio" aria-checked={u.umschlag === a} class:an={u.umschlag === a} onclick={() => (u.umschlag = a)}>
            <span class="muster"><Umschlag umschlag={{ ...ergebnis, umschlag: a }} name="" ohneEtikett /></span><span>{T.uebersicht.umschlaege[a]}</span>
          </button>
        {/each}
      </div>

      <h3>{T.uebersicht.dialog.symbol}</h3>
      <div class="symbolwahl" role="radiogroup" aria-label={T.uebersicht.dialog.symbol}>
        {#each MAPPEN_SYMBOLE as s (s)}
          <button role="radio" aria-checked={u.symbol === s} class:an={u.symbol === s} onclick={() => (u.symbol = s)} aria-label={s}><i class={s}></i></button>
        {/each}
      </div>

      <div class="paar">
        <label><h3>{T.uebersicht.dialog.papier}</h3>
          <select class="feld" value={u.papier?.vorlage ?? ''}
            onchange={(e) => { const id = e.currentTarget.value; u.papier = id ? papierMitVorlage(PAPIER_VORGABE, id) : undefined; }}>
            <option value="">{T.uebersicht.dialog.papierWieEinstellung}</option>
            {#if u.papier && !papierIds.includes(u.papier.vorlage)}<option value={u.papier.vorlage}>{T.papier.vorlagen[u.papier.vorlage] ?? u.papier.vorlage}</option>{/if}
            {#each papierIds as id (id)}<option value={id}>{T.papier.vorlagen[id] ?? id}</option>{/each}
          </select>
        </label>
        <div>
          <h3>{T.uebersicht.dialog.register}</h3>
          <div class="chips">
            {#each vorhanden as titel (titel)}<span class="chip" title={T.uebersicht.dialog.registerVorhanden}>{titel}</span>{/each}
            {#each neueRegister as titel (titel)}
              <span class="chip">{titel}<button class="weg" aria-label={T.uebersicht.dialog.registerEntfernen(titel)} title={T.uebersicht.dialog.registerEntfernen(titel)}
                onclick={() => (neueRegister = neueRegister.filter((x) => x !== titel))}><i class="fa-solid fa-xmark"></i></button></span>
            {/each}
            {#if registerFeld !== null}
              <input use:tastatur={'name'} class="feld chipfeld" {@attach (el) => el.focus()} bind:value={registerFeld} aria-label={T.uebersicht.dialog.registerName}
                onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); registerDazu(); } else if (e.key === 'Escape') { e.stopPropagation(); registerFeld = null; } }}
                onblur={registerDazu} />
            {:else}
              <button class="chip dazu" onclick={() => (registerFeld = '')}><i class="fa-solid fa-plus" aria-hidden="true"></i>{T.uebersicht.dialog.registerNeu}</button>
            {/if}
          </div>
        </div>
      </div>
    </div>
  </div>

  {#snippet fuss()}
    {#if mappe}
      <button class="kt-knopf flach" disabled={laeuft} onclick={() => void archivUmschalten()}>
        <i class="fa-solid fa-box-archive"></i><span>{start.archiv ? T.uebersicht.dialog.ausArchiv : T.uebersicht.dialog.insArchiv}</span>
      </button>
    {/if}
    <span class="luecke"></span>
    <button class="kt-knopf" onclick={onschliessen}>{T.dialog.abbrechen}</button>
    <button class="kt-knopf primaer" disabled={laeuft} onclick={() => void uebernehmen()}>{mappe ? T.uebersicht.dialog.uebernehmen : T.uebersicht.dialog.anlegen}</button>
  {/snippet}
</Dialog>

<style>
  .gestalten { display: grid; grid-template-columns: 230px minmax(0, 1fr); gap: 0; }
  .probe { background: var(--kt-flaeche-leiste); padding: 22px; display: flex; flex-direction: column; gap: 12px; align-items: center; border-radius: 4px; }
  .gross { width: 170px; }
  .leise { color: var(--kt-text-gedimmt); font-size: 0.88em; }
  .felder { padding: 0 0 0 18px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  h3 { font-size: 0.82em; font-weight: 600; color: var(--kt-text-gedimmt); margin: 12px 0 6px; }
  .felder > h3:first-child { margin-top: 0; }
  label { display: block; min-width: 0; }
  .feld { height: max(34px, var(--kt-tippziel)); border-radius: 4px; background: var(--kt-flaeche-hover); border: 0; padding: 0 10px; outline: none; width: 100%; color: var(--kt-text); font: inherit; }
  .paar { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .zwecke { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
  .zwecke button {
    display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 10px 4px; border: 0; border-radius: 5px;
    background: var(--kt-flaeche-hover); color: var(--kt-text-gedimmt); font: inherit; min-width: 0;
  }
  .zwecke button span { overflow: hidden; text-overflow: ellipsis; max-width: 100%; white-space: nowrap; }
  .zwecke button.an { background: var(--kt-akzent-flaeche); color: var(--kt-text); font-weight: 500; }
  .zwecke i { font-size: 1.2em; }
  .zweck-text { color: var(--kt-text-gedimmt); font-size: 0.88em; margin: 4px 0 0; }
  .farbwahl { display: flex; gap: 6px; flex-wrap: wrap; }
  .farbwahl button, .eigen {
    width: max(34px, var(--kt-tippziel)); height: max(34px, var(--kt-tippziel)); border: 0; border-radius: 5px; display: flex;
    align-items: center; justify-content: center; color: #fff; position: relative; overflow: hidden;
  }
  .eigen input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; }
  .umschlagwahl { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; }
  .umschlagwahl button { display: flex; flex-direction: column; gap: 5px; align-items: center; font: inherit; font-size: 0.85em; color: var(--kt-text-gedimmt); padding: 4px; border: 0; border-radius: 5px; background: none; min-width: 0; }
  .umschlagwahl button.an { background: var(--kt-flaeche-aktiv); color: var(--kt-text); font-weight: 500; }
  .muster { width: 100%; }
  .muster :global(.umschlag) { aspect-ratio: 1; }
  .muster :global(.symbol) { display: none; }
  .symbolwahl { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 4px; }
  .symbolwahl button { height: max(34px, var(--kt-tippziel)); border: 0; border-radius: 4px; color: var(--kt-text-gedimmt); background: none; }
  .symbolwahl button.an { background: var(--kt-flaeche-aktiv); color: var(--kt-text); }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
  .chip {
    min-height: max(32px, var(--kt-tippziel)); border: 0; background: var(--kt-flaeche-hover); border-radius: 4px; padding: 0 4px 0 10px;
    color: var(--kt-text); font: inherit; display: inline-flex; gap: 2px; align-items: center;
  }
  .chip:not(:has(.weg)) { padding-right: 10px; }
  .chip.dazu { gap: 6px; color: var(--kt-text-gedimmt); }
  .chip.dazu i { font-size: 0.8em; }
  .weg { border: 0; background: none; color: var(--kt-text-gedimmt); min-width: max(26px, var(--kt-tippziel)); min-height: max(26px, var(--kt-tippziel)); border-radius: 3px; font-size: 0.8em; }
  .weg:hover, .weg:focus-visible { background: var(--kt-flaeche-aktiv); color: var(--kt-text); outline: none; }
  .chipfeld { width: 10rem; }
  select.feld { appearance: auto; }
  .luecke { flex: 1; }

  @media (max-width: 52rem) {
    .gestalten { grid-template-columns: minmax(0, 1fr); }
    .probe { flex-direction: row; justify-content: center; padding: 14px; }
    .gross { width: 110px; }
    .felder { padding: 14px 0 0; }
    .zwecke { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .symbolwahl { grid-template-columns: repeat(auto-fill, minmax(max(34px, var(--kt-tippziel)), 1fr)); }
  }
</style>
