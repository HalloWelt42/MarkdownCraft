<!--
  Eine Hilfe-Seite im echten Editor, nur lesen (erstelleEditor mit modus "lesen" und dem Hilfe-Kontext).
  Bildmarken zeigen das Bildschirmfoto zum Farbschema (bildAnzeige.ts). Jedes Beispiel hat in seiner Kopfzeile, wo sich
  ein Entwurf speichern lässt, die Taste "Ausprobieren" (ausprobieren.ts). Hinter jedem Beispiel liegt eine ruhige
  Fläche von seiner Kopfmarke bis zur Fußmarke (kaesten.ts).
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { erstelleEditor } from '../../editor/index';
  import type { MarkdownCraftEditor } from '../../editor/vertrag';
  import { T } from '../../texte/huelle';
  import { melden } from '../zustand/meldungen.svelte';
  import { ausprobierenMoeglich, beispielAusprobieren } from './ausprobieren';
  import { beispielPlugin, beispielSchluessel } from './beispiele';
  import { bildPlugin } from './bildAnzeige';
  import { istMalbuch, malbuchBilder, malbuchBildOrdner } from './malbuch';
  import { beispielKaesten, type BeispielKaesten } from './kaesten';
  import { hilfeKontext } from './kontext';
  import type { HilfeSeite } from './logik';
  import './hilfe.css';

  interface Props {
    seite: HilfeSeite;
    anker?: string;
    /** Steigt bei jedem Öffnen; derselbe Anker springt dann erneut. */
    sprung: number;
  }

  let { seite, anker, sprung }: Props = $props();

  let ziel: HTMLDivElement;
  let editor = $state.raw<MarkdownCraftEditor | null>(null);
  let kaesten: BeispielKaesten | null = null;

  onMount(() => {
    if (!seite.inhalt.trim()) return;
    let ed: MarkdownCraftEditor;
    try {
      ed = erstelleEditor(ziel, seite.inhalt, hilfeKontext(seite.datei), { modus: 'lesen' });
    } catch {
      melden(T.seite.editorFehlt, 'fehler');
      return;
    }
    ed.tiptap.registerPlugin(istMalbuch(seite.datei) ? bildPlugin(malbuchBilder, malbuchBildOrdner()) : bildPlugin());
    editor = ed;
    const k = beispielKaesten(ziel);
    kaesten = k;
    return () => {
      k.loesen();
      kaesten = null;
      editor = null;
      ed.zerstoeren();
    };
  });

  /** Folgt den Orten für "Speichern unter": Setzt die App sie später, erscheint die Taste nachträglich. */
  const ausprobieren = $derived(ausprobierenMoeglich());

  function oeffnen(index: number): void {
    const beispiel = seite.beispiele[index];
    if (beispiel) void beispielAusprobieren(beispiel);
  }

  $effect(() => {
    const ed = editor;
    if (!ed) return;
    ed.tiptap.unregisterPlugin(beispielSchluessel);
    ed.tiptap.registerPlugin(beispielPlugin(ausprobieren ? oeffnen : null));
    requestAnimationFrame(() => kaesten?.messen());
  });

  $effect(() => {
    const ed = editor;
    const gesucht = anker;
    void sprung;
    if (!ed || !gesucht) return;
    requestAnimationFrame(() => ed.springeZu(gesucht));
  });
</script>

<div class="editor" bind:this={ziel}></div>
