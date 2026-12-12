<!--
  Brücke der Desktop-App (nur in Tauri eingehängt): natives Menü aus dem Befehlsregister, Fenstertitel, Öffnen von
  außen (Dateizuordnung, Dock, Einzelinstanz, Ablegen aufs Fenster), "Speichern unter" mit dem Dialog des Systems,
  die Herkünfte eingerichteter Anbindungen für eingebettete Seiten (wirken ab dem nächsten Start) und die Verbindung
  mit der Cloud: Verlangt der Sync-Dienst sie, bittet eine Meldung darum; nach dem Verbinden oder mit einer neuen
  Adresse geht es sofort weiter. Führt die neue Adresse zu einem anderen Sync-Dienst, folgt `dienstwechsel.ts`:
  Ein offener zentraler Bereich des vorigen schließt, und eine Meldung nennt, was dort noch wartet.
  Zeigt beim Ziehen eines Ordners oder Dokuments über das Fenster, was beim Loslassen passiert. Meldet, wenn ein Link
  nicht nach außen durfte oder das System ihn nicht öffnen konnte. Beenden, Schließen des Fensters und
  Neustart schließen vorher offene Eingaben ab und sichern (`beenden.ts`).
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { anbindungNeuLesen } from '../../ablage/index';
  import { TauriAblage, tauriAufrufe } from '../../ablage/tauri';
  import { anbindungen } from '../../kern/anbindungen.svelte';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { dokumente } from '../../kern/dokument.svelte';
  import { TAURI_TEXTE as T } from '../../texte/tauri';
  import { fehlerText, istAbbruch } from '../logik/fehler';
  import { melden, meldungSchliessen } from '../zustand/meldungen.svelte';
  import { ablage } from '../dienste/ablage';
  import * as aktion from '../dienste/aktionen';
  import { dienstwechselFolgen } from '../dienste/dienstwechsel';
  import { einzeldateiZieleSetzen, uebergabeOeffnen } from '../start/oeffnen';
  import AnmeldeDialog from './AnmeldeDialog.svelte';
  import { aussenMeldungenAnmelden } from './aussen';
  import { beendenAnbinden } from './beenden';
  import { einbettungenBeobachten } from './einbettungen.svelte';
  import { menueStarten } from './menue.svelte';
  import { fensterTitel } from './titel';
  import { uebergabeAnmelden, type ZiehenAnzeige } from './uebergabe';
  import { appZugang, zugang } from './zugang.svelte';

  const tauriAblage = ablage instanceof TauriAblage ? ablage : null;
  // Vor dem ersten Anzeigen: "Speichern unter" bietet den Speicherdialog des Systems.
  if (tauriAblage) einzeldateiZieleSetzen(tauriAblage.einzeldateiZiele());

  let ziehen = $state<ZiehenAnzeige | null>(null);

  /** Speicher und Anbindungen nach dem Verbinden oder einer neuen Adresse, dann die Folgen eines anderen Dienstes. */
  async function dienstFolgen(): Promise<void> {
    const wechsel = await anbindungNeuLesen().catch(() => null);
    void anbindungen.neuAnbinden();
    await dienstwechselFolgen(wechsel);
  }
  let menue: ReturnType<typeof menueStarten> | null = null;

  const titel = $derived(fensterTitel(T.app, arbeitsbereich.zustand.bereich, dokumente.zustand.aktuell?.titel));
  $effect(() => {
    void getCurrentWindow().setTitle(titel).catch(() => undefined);
  });

  // Ein anderer Bereich ist offen: "Zuletzt geöffnet" im Menü auffrischen.
  $effect(() => {
    void arbeitsbereich.zustand.bereich;
    menue?.neuBauen();
  });

  onMount(() => {
    const aufrufe = tauriAufrufe();
    menue = menueStarten({
      zuletzt: () => ablage.zuletzt(),
      zuletztOeffnen: (eintrag) => void aktion.zuletztFortsetzen(eintrag),
    });
    let beendenAbmelden: (() => void) | null = null;
    const uebergabeAbmelden = tauriAblage
      ? uebergabeAnmelden({
          ablage: tauriAblage,
          oeffnen: (bereich) => uebergabeOeffnen(bereich),
          melden,
          fehlerText: (f) => (istAbbruch(f) ? null : fehlerText(f, 'oeffnen')),
          anzeigen: (a) => (ziehen = a),
        })
      : () => undefined;
    const einbettungenAbmelden = tauriAblage ? einbettungenBeobachten(tauriAblage, anbindungen) : () => undefined;
    let zugangAbmelden: (() => void) | null = null;
    let aussenAbmelden: (() => void) | null = null;
    let beendet = false;
    void beendenAnbinden(aufrufe, aktion.beendenFreigeben)
      .then((ab) => (beendet ? ab() : (beendenAbmelden = ab)))
      .catch(() => undefined);
    if (tauriAblage) {
      void aussenMeldungenAnmelden(aufrufe, melden)
        .then((ab) => (beendet ? ab() : (aussenAbmelden = ab)))
        .catch(() => undefined);
    }
    // Die Bitte ums Verbinden geht, sobald die App verbunden ist.
    let bitte: number | null = null;
    if (tauriAblage) {
      void appZugang()
        .starten({
          noetig: () => (bitte = melden(T.cloud.meldung, 'info', { titel: T.cloud.verbinden, ausfuehren: () => (zugang.dialog = true) })),
          neuVerbinden: () => {
            if (bitte !== null && zugang.stand?.konto) meldungSchliessen(bitte);
            // Speicher neu einlesen: Wieder verbunden, sendet der Ausgang von selbst; die Anbindungen fragen neu.
            void dienstFolgen();
          },
        })
        .then((ab) => (beendet ? ab() : (zugangAbmelden = ab)));
      void anbindungen.starten();
    }
    return () => {
      beendet = true;
      beendenAbmelden?.();
      zugangAbmelden?.();
      aussenAbmelden?.();
      menue?.beenden();
      menue = null;
      uebergabeAbmelden();
      einbettungenAbmelden();
    };
  });
</script>

{#if zugang.dialog}<AnmeldeDialog />{/if}

{#if ziehen}
  <div class="ablegen" aria-live="polite">
    <p>
      <i class={ziehen === 'ordner' ? 'fa-regular fa-folder-open' : 'fa-regular fa-file-lines'} aria-hidden="true"></i>
      <span>{ziehen === 'ordner' ? T.ablegen.ordner : T.ablegen.dokument}</span>
    </p>
  </div>
{/if}

<style>
  .ablegen {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: grid;
    place-items: center;
    padding: var(--kt-abstand-3);
    background: color-mix(in srgb, var(--kt-flaeche-inhalt) 70%, transparent);
    pointer-events: none;
  }
  p {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    max-width: 100%;
    margin: 0;
    padding: var(--kt-abstand-2) var(--kt-abstand-3);
    border: 1px solid var(--kt-linie);
    border-radius: 4px;
    background: var(--kt-flaeche-schwebend);
    box-shadow: var(--kt-schatten);
    color: var(--kt-text);
    font-family: var(--kt-schrift-ui);
    font-size: 1rem;
    overflow-wrap: anywhere;
  }
  i { color: var(--kt-symbol); }
</style>
