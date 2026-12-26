<!--
  Getippter Eintrag im Notizkalender (Entwurf Kalender 01): Art (Termin, Ganztägig, Aufgabe, Geburtstag,
  Sticker), Text, Tag und Zeit, Wiederholen, Erinnern, Farbe und Sticker. Zu einem Termin legt "Mitschrift anlegen"
  eine Handschrift in einer Mappe an und merkt sie am Eintrag. Jeder Eintrag außer einem Sticker kann eine Mappe der
  Übersicht mitbringen, etwa ein größeres Vorhaben an diesem Tag; sie öffnet von hier und vom Kalender aus.
  Mitschrift und Mappe liegen im Bereich, aus dem man in den gemeinsamen Kalender kam (`Eintrag.ort`).
  Entfernen lässt sich mit "Rückgängig" zurückholen.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import {
    EINTRAG_ARTEN, EINTRAG_FARBEN, ERINNERUNGEN, STICKER, WIEDERHOLUNGEN, neueEintragsKennung, zeitraum, type Eintrag, type EintragArt,
  } from '../../kalender/angaben';
  import { teile, type Tag } from '../../kalender/datum';
  import { blattSchreiben } from '../../handschrift/format/svg';
  import { neuesBlatt } from '../../handschrift/modell';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { tastatur } from '../../kern/tastaturart';
  import { T } from '../../texte/huelle';
  import { farbWert } from '../../uebersicht/umschlag';
  import Dialog from '../bausteine/Dialog.svelte';
  import * as aktion from '../dienste/aktionen';
  import { fehlerText } from '../logik/fehler';
  import { melden } from '../zustand/meldungen.svelte';
  import { kalenderAendern } from './kalender.svelte';
  import { kalenderBereich } from './kalenderbereich.svelte';
  import type { KalenderSicht } from './sicht.svelte';

  interface Props {
    sicht: KalenderSicht;
    onschliessen: () => void;
  }

  let { sicht, onschliessen }: Props = $props();

  const E = T.kalender.eintrag;
  const ZEIT = /^([01]\d|2[0-3]):[0-5]\d$/;
  const u = untrack(() => sicht.umgebung);
  const offen = untrack(() => sicht.eintrag)!;
  const vorhanden = offen.id && u ? u.angaben.eintraege[offen.id] : undefined;
  const grenzen = u ? zeitraum(u.angaben) : null;

  let art = $state<EintragArt>(vorhanden?.art ?? 'termin');
  let text = $state(vorhanden?.text ?? offen.vorlage?.text ?? '');
  let tag = $state<Tag>(vorhanden?.tag ?? offen.tag);
  let bis = $state<string>(vorhanden?.bis ?? '');
  let von = $state(vorhanden?.von ?? offen.vorlage?.von ?? '');
  let ende = $state(vorhanden?.ende ?? '');
  let wiederholung = $state<string>(vorhanden?.wiederholung ?? '');
  let erinnern = $state<string>(vorhanden?.erinnern ?? '');
  let farbe = $state<string>(vorhanden?.farbe ?? 'blau');
  let sticker = $state<string>(vorhanden?.sticker ?? STICKER[0][0]);
  let mappe = $state('');
  /** Verknüpfte Mappe (Ordnerpfad); leer heißt keine. */
  let verknuepft = $state(vorhanden?.mappe ?? '');
  let laeuft = $state(false);

  /** Wo Mitschrift und Mappe liegen: beim vorhandenen Eintrag sein Ort, sonst der Bereich, aus dem man kam. */
  const ort = vorhanden?.ort ?? kalenderBereich.ort();
  const mappen = $derived(kalenderBereich.mappenFuer(ort));
  const schreiben = $derived(!!arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben);
  /** Die verknüpfte Mappe, wenn es sie (noch) gibt. */
  const verknuepfteMappe = $derived(kalenderBereich.mappeVon({ mappe: verknuepft, ort }));

  function datum(t: Tag): string {
    const { tag: d, monat } = teile(t);
    return T.kalender.datum(d, T.kalender.monate[monat - 1]);
  }

  /** Der Eintrag aus den Feldern; ein Fehler als Text, sonst der Eintrag. */
  function bauen(): Eintrag | string {
    const t = text.trim();
    if (!t && art !== 'sticker') return E.textFehlt;
    if (art === 'termin' && von && !ZEIT.test(von)) return E.zeitFalsch;
    if (art === 'termin' && ende && (!ZEIT.test(ende) || !von)) return E.zeitFalsch;
    if (art === 'termin' && von && ende && ende <= von) return E.endeVorBeginn;
    if (art === 'ganztag' && bis && bis < tag) return E.endeVorBeginn;
    const e: Eintrag = { art, tag, text: t || T.kalender.stickerNamen[sticker as keyof typeof T.kalender.stickerNamen], geaendert: Date.now() };
    if (art === 'ganztag' && bis && bis !== tag) e.bis = bis as Tag;
    if (art === 'termin' && von) e.von = von;
    if (art === 'termin' && von && ende) e.ende = ende;
    if (art !== 'geburtstag' && art !== 'sticker' && wiederholung) e.wiederholung = wiederholung as Eintrag['wiederholung'];
    if (art !== 'sticker' && art !== 'aufgabe' && erinnern && (erinnern !== 'stunde' || (art === 'termin' && von))) e.erinnern = erinnern as Eintrag['erinnern'];
    if (art !== 'sticker') e.farbe = farbe as Eintrag['farbe'];
    if (art === 'sticker') e.sticker = sticker as Eintrag['sticker'];
    if (art === 'aufgabe' && vorhanden?.erledigt) e.erledigt = true;
    if (vorhanden?.mitschrift) e.mitschrift = vorhanden.mitschrift;
    if (art !== 'sticker' && verknuepft) e.mappe = verknuepft;
    if (vorhanden?.herkunft) e.herkunft = vorhanden.herkunft;
    if ((e.mitschrift || e.mappe) && ort) e.ort = ort;
    return e;
  }

  async function speichern(zusatz?: Partial<Eintrag>): Promise<string | null> {
    if (!u) return null;
    const e = bauen();
    if (typeof e === 'string') {
      melden(e, 'fehler');
      return null;
    }
    const id = offen.id ?? neueEintragsKennung();
    laeuft = true;
    try {
      const neu = await kalenderAendern(u.ordner, (k) => ({ ...k, eintraege: { ...k.eintraege, [id]: { ...e, ...zusatz } } }));
      return neu ? id : null;
    } finally {
      laeuft = false;
    }
  }

  async function eintragen(): Promise<void> {
    if (await speichern()) onschliessen();
  }

  async function entfernen(): Promise<void> {
    if (!u || !offen.id || !vorhanden) return;
    const id = offen.id;
    const alt = vorhanden;
    const ordner = u.ordner;
    const neu = await kalenderAendern(ordner, (k) => {
      const { [id]: _weg, ...rest } = k.eintraege;
      return { ...k, eintraege: rest };
    });
    if (!neu) return;
    onschliessen();
    melden(E.entfernt(alt.text), 'info', { titel: E.rueckgaengig, ausfuehren: () => void kalenderAendern(ordner, (k) => ({ ...k, eintraege: { ...k.eintraege, [id]: alt } })) });
  }

  /**
   * Legt eine Handschrift zum Termin in der gewählten Mappe an, merkt sie am Eintrag und öffnet sie. Liegt der Ort in
   * einem anderen Bereich, entsteht sie dort (`kalenderBereich.mitschriftAnlegen`).
   */
  async function mitschriftAnlegen(): Promise<void> {
    const titel = T.kalender.mitschrift.titel(text.trim() || E.arten.termin, datum(tag));
    const inhalt = blattSchreiben(neuesBlatt(einstellungen.papierwahl.neue));
    if (u && ort && !kalenderBereich.hier(ort)) {
      laeuft = true;
      try {
        const id = await speichern({ ort });
        if (!id) return;
        onschliessen();
        await kalenderBereich.mitschriftAnlegen(u.ordner, id, ort, mappe, titel, inhalt);
      } finally {
        laeuft = false;
      }
      return;
    }
    laeuft = true;
    try {
      const eltern = mappe ? (arbeitsbereich.knoten(mappe)?.id ?? null) : null;
      const erg = await arbeitsbereich.handschriftAnlegen(eltern, titel, inhalt);
      if (!erg.ok) {
        melden(fehlerText(erg.fehler, 'anlegen'), 'fehler');
        return;
      }
      const id = await speichern({ mitschrift: erg.wert });
      if (!id) return;
      onschliessen();
      await aktion.seiteOeffnen(erg.wert);
    } finally {
      laeuft = false;
    }
  }

  /** Öffnet die verknüpfte Mappe in der Übersicht; eine gerade gewählte wird vorher mit dem Eintrag gespeichert. */
  async function mappeOeffnen(): Promise<void> {
    if (!verknuepfteMappe) return;
    if (schreiben && verknuepft !== (vorhanden?.mappe ?? '') && !(await speichern())) return;
    onschliessen();
    await kalenderBereich.oeffnenIn(ort, { mappe: verknuepfteMappe.pfad });
  }

  async function mitschriftOeffnen(): Promise<void> {
    if (!vorhanden?.mitschrift) return;
    onschliessen();
    await kalenderBereich.oeffnenIn(vorhanden.ort, { seite: vorhanden.mitschrift });
  }

  function tasten(e: KeyboardEvent): void {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void eintragen();
    }
  }
</script>

<Dialog titel={vorhanden ? E.aendern : E.neuAm(datum(tag))} {onschliessen} breite="mittel">
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="eintrag" onkeydown={tasten}>
    <div class="arten" role="radiogroup" aria-label={E.text}>
      {#each EINTRAG_ARTEN as a (a)}
        <button role="radio" aria-checked={art === a} class:an={art === a} disabled={!schreiben} onclick={() => (art = a)}>{E.arten[a]}</button>
      {/each}
    </div>

    {#if art !== 'sticker'}
      <label><h3>{E.text}</h3>
        <!-- svelte-ignore a11y_autofocus -->
        <input class="feld" use:tastatur={'zeile'} bind:value={text} placeholder={E.platzhalter[art]} readonly={!schreiben} autofocus /></label>
    {/if}

    <div class="paar">
      <label><h3>{E.tag}</h3><input use:tastatur={'kennung'} class="feld" type="date" bind:value={tag} min={grenzen?.von} max={grenzen?.bis} readonly={!schreiben} /></label>
      {#if art === 'ganztag'}
        <label><h3>{E.bis}</h3><input use:tastatur={'kennung'} class="feld" type="date" bind:value={bis} min={tag} max={grenzen?.bis} readonly={!schreiben} /></label>
      {/if}
    </div>
    {#if art === 'termin'}
      <div class="paar">
        <label><h3>{E.von}</h3><input use:tastatur={'kennung'} class="feld" type="time" bind:value={von} readonly={!schreiben} /></label>
        <label><h3>{E.ende}</h3><input use:tastatur={'kennung'} class="feld" type="time" bind:value={ende} readonly={!schreiben} /></label>
      </div>
    {/if}

    {#if art !== 'sticker' && art !== 'geburtstag'}
      <div class="paar">
        <label><h3>{E.wiederholen}</h3>
          <select class="feld" bind:value={wiederholung} disabled={!schreiben}>
            <option value="">{E.wiederholungen.nie}</option>
            {#each WIEDERHOLUNGEN as w (w)}<option value={w}>{E.wiederholungen[w]}</option>{/each}
          </select></label>
        {#if art !== 'aufgabe'}
          <label><h3>{E.erinnern}</h3>
            <select class="feld" bind:value={erinnern} disabled={!schreiben}>
              <option value="">{E.erinnerungen.nicht}</option>
              {#each ERINNERUNGEN as r (r)}{#if r !== 'stunde' || (art === 'termin' && von)}<option value={r}>{E.erinnerungen[r]}</option>{/if}{/each}
            </select></label>
        {/if}
      </div>
    {:else if art === 'geburtstag'}
      <label><h3>{E.erinnern}</h3>
        <select class="feld" bind:value={erinnern} disabled={!schreiben}>
          <option value="">{E.erinnerungen.nicht}</option>
          <option value="morgen">{E.erinnerungen.morgen}</option>
        </select></label>
    {/if}

    {#if art === 'sticker'}
      <h3>{E.sticker}</h3>
      <div class="sticker" role="radiogroup" aria-label={E.sticker}>
        {#each STICKER as [id, symbol] (id)}
          {@const name = T.kalender.stickerNamen[id]}
          <button role="radio" aria-checked={sticker === id} class:an={sticker === id} title={name} aria-label={name} disabled={!schreiben}
            onclick={() => (sticker = id)}><i class={symbol}></i></button>
        {/each}
      </div>
    {:else}
      <h3>{E.farbe}</h3>
      <div class="farben" role="radiogroup" aria-label={E.farbe}>
        {#each EINTRAG_FARBEN as f (f)}
          <button role="radio" aria-checked={farbe === f} title={E.farben[f]} aria-label={E.farben[f]} style:background={farbWert(f)} disabled={!schreiben}
            onclick={() => (farbe = f)}>{#if farbe === f}<i class="fa-solid fa-check"></i>{/if}</button>
        {/each}
      </div>
    {/if}

    {#if art === 'termin' && schreiben}
      <h3>{E.mitschrift}</h3>
      {#if vorhanden && kalenderBereich.mitschriftDa(vorhanden)}
        <button class="kt-knopf" onclick={() => void mitschriftOeffnen()}><i class="fa-regular fa-file-lines"></i> {E.mitschriftOeffnen}</button>
      {:else}
        <div class="paar">
          <select class="feld" bind:value={mappe} aria-label={E.mitschriftWo}>
            <option value="">{E.ohneMappe}</option>
            {#each mappen as m (m.pfad)}<option value={m.pfad}>{m.titel}</option>{/each}
          </select>
          <button class="kt-knopf" disabled={laeuft} onclick={() => void mitschriftAnlegen()}><i class="fa-solid fa-pen-nib"></i> {E.mitschriftAnlegen}</button>
        </div>
      {/if}
    {/if}
    {#if art !== 'sticker' && (schreiben || verknuepft)}
      <h3>{E.mappe}</h3>
      {#if verknuepfteMappe}
        <div class="paar">
          <button class="kt-knopf" onclick={() => void mappeOeffnen()} title={E.mappeOeffnen(verknuepfteMappe.titel)}>
            <i class="fa-regular fa-folder-open" style:color={farbWert(verknuepfteMappe.farbe)}></i> <span class="name">{verknuepfteMappe.titel}</span>
          </button>
          {#if schreiben}<button class="kt-knopf flach" onclick={() => (verknuepft = '')}>{E.mappeLoesen}</button>{/if}
        </div>
      {:else if verknuepft}
        <div class="paar">
          <p class="leise">{E.mappeFehlt}</p>
          {#if schreiben}<button class="kt-knopf flach" onclick={() => (verknuepft = '')}>{E.mappeLoesen}</button>{/if}
        </div>
      {:else}
        <select class="feld" bind:value={verknuepft} aria-label={E.mappeWaehlen} disabled={!mappen.length}>
          <option value="">{mappen.length ? E.mappeKeine : E.mappeKeineDa}</option>
          {#each mappen as m (m.pfad)}<option value={m.pfad}>{m.titel}</option>{/each}
        </select>
      {/if}
    {/if}
    {#if vorhanden?.herkunft === 'ferien'}<p class="leise">{E.ferien}</p>{/if}
  </div>
  {#snippet fuss()}
    {#if vorhanden && schreiben}
      <button class="kt-knopf flach" disabled={laeuft} onclick={() => void entfernen()}>{E.entfernen}</button>
    {/if}
    <span class="luecke"></span>
    <button class="kt-knopf" onclick={onschliessen}>{E.abbrechen}</button>
    {#if schreiben}
      <button class="kt-knopf primaer" disabled={laeuft} onclick={() => void eintragen()}>{vorhanden ? E.uebernehmen : E.eintragen}</button>
    {/if}
  {/snippet}
</Dialog>

<style>
  .eintrag { display: flex; flex-direction: column; gap: 4px; }
  h3 { font-size: 0.82em; font-weight: 600; color: var(--kt-text-gedimmt); margin: 12px 0 6px; }
  label { display: block; min-width: 0; }
  .feld { height: max(34px, var(--kt-tippziel)); border-radius: 4px; background: var(--kt-flaeche-hover); border: 0; padding: 0 10px; outline: none; width: 100%; color: var(--kt-text); font: inherit; }
  select.feld { appearance: auto; }
  .paar { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; align-items: end; }
  .arten { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px; }
  .arten button, .sticker button {
    min-height: max(34px, var(--kt-tippziel)); border: 0; border-radius: 5px; background: var(--kt-flaeche-hover); color: var(--kt-text-gedimmt);
    font: inherit; padding: 0 4px; min-width: 0; overflow-wrap: anywhere;
  }
  .arten button.an, .sticker button.an { background: var(--kt-akzent-flaeche); color: var(--kt-text); font-weight: 500; }
  .sticker { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 4px; }
  .farben { display: flex; gap: 6px; flex-wrap: wrap; }
  .farben button { width: max(34px, var(--kt-tippziel)); height: max(34px, var(--kt-tippziel)); border: 0; border-radius: 5px; color: #fff; }
  .leise { color: var(--kt-text-gedimmt); font-size: 0.88em; margin: 8px 0 0; }
  .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .luecke { flex: 1; }
  @media (max-width: 40rem) {
    .arten { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .sticker { grid-template-columns: repeat(5, minmax(0, 1fr)); }
  }
</style>
