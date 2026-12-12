<!--
  Dialog "Mit der Cloud verbinden": öffnet sich auf Wunsch aus der Meldung, wenn der Dienst eine Verbindung
  verlangt (nie von selbst mitten im Schreiben). Schließt nach dem Verbinden von selbst.
-->
<script lang="ts">
  import Dialog from '../bausteine/Dialog.svelte';
  import { TAURI_TEXTE } from '../../texte/tauri';
  import KoppelFormular from './KoppelFormular.svelte';
  import { zugang } from './zugang.svelte';
</script>

<Dialog titel={TAURI_TEXTE.cloud.dialog} breite="schmal" onschliessen={() => (zugang.dialog = false)}>
  <KoppelFormular />
</Dialog>
