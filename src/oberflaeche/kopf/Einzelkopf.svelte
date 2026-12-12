<!--
  Schlanker Kopf im Einzeldatei-Modus, statt Seitenleiste und Pfad: Startseite, Dateiname mit Ort,
  Speicherzustand, "Speichern unter", "In Ordner öffnen" (wo der Ordner zugänglich ist), Darstellung, Ansicht,
  Gliederung (nur Markdown) und Seitenmenü. Im schmalen Kopf stehen die Knöpfe ohne Beschriftung. Passen sie nicht
  neben den Mindestplatz des Dateinamens (gemessen), wandern sie ins Seitenmenü; "Speichern unter" und
  Darstellung öffnen sich dann am Menüknopf, ein Punkt dort zeigt den Zustand. Reicht es auch dann nicht, wandert das
  Haus als erster Eintrag ins Seitenmenü.
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { dokumente } from '../../kern/dokument.svelte';
  import { dateiName, ENDUNG_JE_ART } from '../../kern/pfade';
  import { T } from '../../texte/huelle';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import DarstellungsWahl from '../leiste/DarstellungsWahl.svelte';
  import { anzeige } from '../zustand/anzeige.svelte';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { gliederungMoeglich, gliederungSichtbar, gliederungUmschalten } from '../zustand/flaechen';
  import * as aktion from '../dienste/aktionen';
  import { imOrdnerOeffnen, offenOhneOrt, ordnerZugaenglich, speicherOrte } from '../start/oeffnen';
  import { speicherwahl } from '../dienste/speicherwahl.svelte';
  import { erreichbareSpeicher } from '../dienste/uebernehmen';
  import AnsichtWahl from './AnsichtWahl.svelte';
  import MenueKnopf from './MenueKnopf.svelte';
  import Seitenmenue from './Seitenmenue.svelte';
  import SpeichernUnter from './SpeichernUnter.svelte';
  import Speicherzustand from './Speicherzustand.svelte';
  import Netzhinweis from './Netzhinweis.svelte';
  import { KopfPlatz } from './kopfplatz.svelte';
  import { ART_SYMBOL, artKlasse, artVonDokument } from '../logik/arten';

  const dok = $derived(dokumente.zustand.aktuell);
  const bereich = $derived(arbeitsbereich.zustand.bereich);
  const kopf = $derived(anzeige.aufteilung.kopf);
  const voll = $derived(kopf === 'voll');
  const gliederungOffen = $derived(gliederungSichtbar());
  const name = $derived(dok?.pfad ? dateiName(dok.pfad) : dok ? `${dok.titel}${ENDUNG_JE_ART[dok.art]}` : (bereich?.name ?? ''));
  /** Noch ohne Ort: Entwurf oder Sicherung im Browser bzw. in der App. */
  const ohneOrt = $derived(!!dok && offenOhneOrt());
  /** Wo die Datei liegt, sofern nicht auf dem Gerät: noch nirgends (neu) oder im Speicher des Browsers. */
  const ort = $derived(ohneOrt ? T.einzel.nochOhneOrt : bereich?.faehigkeiten.dauerhaft ? '' : T.einzel.ortBrowser);
  /** "Speichern unter" gibt es, wo ein Ort auf dem Gerät oder ein erreichbarer zentraler Speicher bereitsteht. */
  const orte = $derived([...speicherOrte(), ...erreichbareSpeicher(speicherwahl.spalten)]);
  const mitOrdner = $derived(ordnerZugaenglich(bereich));
  const art = $derived(artVonDokument(dok?.art ?? 'markdown'));

  let menueKnopf = $state<HTMLButtonElement | null>(null);
  let unterKnopf = $state<HTMLButtonElement | null>(null);
  let darstellungKnopf = $state<HTMLButtonElement | null>(null);
  let menueOffen = $state(false);
  const platz = new KopfPlatz();
  const eng = $derived(platz.eng);
  const ohneHaus = $derived(platz.ohneHaus);
  /** Im engen Kopf stehen "Speichern unter" und Darstellung im Seitenmenü und öffnen sich an seinem Knopf. */
  const unterAnker = $derived(eng ? menueKnopf : unterKnopf);
  const darstellungAnker = $derived(eng ? menueKnopf : darstellungKnopf);

  /**
   * Höchstens eine Schwebefläche: "Speichern unter" und Darstellung stehen in der Sitzung, weil Befehle sie öffnen
   * (Mod+S bei einem Dokument ohne Ort, "Darstellung" aus der Befehlspalette).
   */
  type Flaeche = 'menue' | 'unter' | 'darstellung';
  const offen = $derived<Flaeche | null>(sitzung.speichernUnterOffen ? 'unter' : sitzung.darstellungOffen ? 'darstellung' : menueOffen ? 'menue' : null);

  function setzen(was: Flaeche | null): void {
    menueOffen = was === 'menue';
    sitzung.speichernUnterOffen = was === 'unter';
    sitzung.darstellungOffen = was === 'darstellung';
  }

  function umschalten(was: Flaeche): void {
    setzen(offen === was ? null : was);
  }
</script>

{#snippet dateiEintraege(tun: (handlung: () => unknown) => void)}
  {#if orte.length > 0}
    <MenueEintrag symbol="fa-regular fa-floppy-disk" titel={T.einzel.speichernUnter} role="menuitem" aria-haspopup="dialog" onclick={() => setzen('unter')} />
  {/if}
  {#if mitOrdner}
    <MenueEintrag symbol="fa-regular fa-folder-open" titel={T.einzel.imOrdnerOeffnen} role="menuitem" onclick={() => tun(imOrdnerOeffnen)} />
  {/if}
  <MenueEintrag symbol="fa-solid fa-palette" titel={T.leiste.darstellung} role="menuitem" aria-haspopup="dialog" onclick={() => setzen('darstellung')} />
{/snippet}

<!-- Das Haus wandert nur, wo es ein Seitenmenü gibt (mit offenem Dokument). -->
{#snippet haus(wandert: boolean)}
  <button class="kt-symbolknopf" data-kopf={wandert ? 'haus' : undefined} title={T.leiste.zurStart} aria-label={T.leiste.zurStart}
    onclick={() => void aktion.bereichSchliessen()}>
    <i class="fa-solid fa-house"></i>
  </button>
{/snippet}

<header class="kopf kt-nicht-drucken" data-stufe={platz.stufe} {@attach platz.beobachten}>
  {#if dok}
    <div class="kt-kopf-ort" class:weg={ohneHaus} data-kopf="ort" inert={ohneHaus} aria-hidden={ohneHaus ? 'true' : undefined}>
      {@render haus(true)}
    </div>
  {:else}
    {@render haus(false)}
  {/if}
  <div class="datei" data-kopf="pfad" title={ort ? `${name} (${ort})` : name}>
    <i class="{ART_SYMBOL[art]} {artKlasse(art)} kt-art-symbol" aria-hidden="true"></i>
    <h1 class="name">{name}</h1>
    {#if ort}<span class="ort">{ort}</span>{/if}
  </div>
  {#if dok}
    <div class="kt-kopf-ort" class:weg={eng} data-kopf="ort" inert={eng} aria-hidden={eng ? 'true' : undefined}>
      <div class="rechts" data-kopf="zusatz">
        <Netzhinweis />
        <Speicherzustand />
        {#if orte.length > 0}
          <button bind:this={unterKnopf} class="kt-knopf" class:primaer={ohneOrt} class:flach={!ohneOrt}
            title={T.einzel.speichernUnter} aria-label={voll ? undefined : T.einzel.speichernUnter}
            aria-haspopup="dialog" aria-expanded={offen === 'unter'} onclick={() => umschalten('unter')}>
            <i class="fa-regular fa-floppy-disk"></i>{#if voll}<span>{T.einzel.speichernUnter}</span>{/if}
          </button>
        {/if}
        {#if mitOrdner}
          <button class="kt-knopf flach" title={T.einzel.imOrdnerOeffnen} aria-label={voll ? undefined : T.einzel.imOrdnerOeffnen}
            onclick={() => void imOrdnerOeffnen()}>
            <i class="fa-regular fa-folder-open"></i>{#if voll}<span>{T.einzel.imOrdnerOeffnen}</span>{/if}
          </button>
        {/if}
        {#if kopf !== 'schlank'}
          <AnsichtWahl beschriftet={voll} />
        {/if}
        <button bind:this={darstellungKnopf} class="kt-symbolknopf" class:aktiv={offen === 'darstellung'} title={T.leiste.darstellung}
          aria-label={T.leiste.darstellung} aria-haspopup="dialog" aria-expanded={offen === 'darstellung'} onclick={() => umschalten('darstellung')}>
          <i class="fa-solid fa-palette"></i>
        </button>
        {#if gliederungMoeglich()}
          <button class="kt-symbolknopf" class:aktiv={gliederungOffen} title={T.kopf.gliederung} aria-label={T.kopf.gliederung}
            aria-pressed={gliederungOffen} onclick={gliederungUmschalten}>
            <i class="fa-solid fa-list"></i>
          </button>
        {/if}
      </div>
    </div>
    <MenueKnopf bind:knopf={menueKnopf} offen={offen === 'menue'} mitZustand={eng} onclick={() => umschalten('menue')} />
  {/if}
</header>

{#if offen === 'menue'}
  <Seitenmenue anker={menueKnopf} mitAnsicht={kopf === 'schlank' || eng} {eng} mitHaus={ohneHaus} datei={dateiEintraege} onschliessen={() => setzen(null)} />
{:else if offen === 'unter'}
  <SpeichernUnter anker={unterAnker} onschliessen={() => setzen(null)} />
{:else if offen === 'darstellung'}
  <Schwebend anker={darstellungAnker} art="popover" lage="unten-rechts" klasse="darstellung" beschriftung={T.darstellung.titel}
    onschliessen={() => setzen(null)}>
    <DarstellungsWahl />
  </Schwebend>
{/if}

<style>
  .kopf {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    flex: none;
    min-width: 0;
    min-height: var(--kt-kopf);
    padding: var(--kt-abstand-1) var(--kt-abstand-3);
    background: var(--kt-flaeche-inhalt);
  }
  .datei {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    flex: 1;
    min-width: 0;
    color: var(--kt-text);
  }
  .datei > i { flex: none; color: var(--kt-symbol); }
  .name {
    margin: 0;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.95rem;
    font-weight: 600;
  }
  .ort { flex: none; color: var(--kt-text-gedimmt); font-size: 0.8rem; white-space: nowrap; }
  .rechts {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    flex: none;
  }
  /* Schmal hat der Dateiname Vorrang vor dem Ort (der Ort steht weiter im Titel der Zeile). */
  @media (max-width: 48rem) {
    .kopf { padding-left: var(--kt-rand-telefon); padding-right: var(--kt-rand-telefon); }
    .ort { display: none; }
  }
</style>
