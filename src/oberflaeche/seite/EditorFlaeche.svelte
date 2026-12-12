<!--
  Bindet den Editor ein (erstelleEditor mit dem EditorKontext). Bleibt während der Quelltextansicht
  verborgen erhalten, damit Rückgängig und Auswahl nicht verloren gehen. Offene Eingaben im Editor überstehen das
  Neuladen wie die Felder des Seitenkopfs (`entwuerfe.ts`).
-->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { erstelleEditor } from '../../editor/index';
  import { dokumente } from '../../kern/dokument.svelte';
  import { T } from '../../texte/huelle';
  import { editorKontext } from '../editorKontext';
  import { melden } from '../zustand/meldungen.svelte';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { aenderungMelden } from '../dienste/text';
  import { gliederungAktualisieren, gliederungPlanen } from '../dienste/gliederung';
  import { springen } from '../dienste/aktionen';
  import { absaetzeDimmen } from '../zustand/schreibansicht';
  import { einfuegeBefehleAnmelden } from '../dienste/einfuegebefehle';
  import { vorVerlassenAnmelden } from '../dienste/verlassen';
  import { entwurfAnmelden } from '../dienste/entwuerfe';
  import { eingabenEntwuerfePruefen } from '../../editor/eingaben';

  let { verborgen }: { verborgen: boolean } = $props();

  let ziel: HTMLDivElement;

  onMount(() => {
    const dok = dokumente.zustand.aktuell;
    if (!dok) return;
    let editor;
    try {
      editor = erstelleEditor(ziel, dok.text, editorKontext, { modus: sitzung.ansicht === 'lesen' ? 'lesen' : 'bearbeiten' });
    } catch {
      melden(T.seite.editorFehlt, 'fehler');
      sitzung.ansicht = 'quelltext';
      return;
    }
    const ed = editor;
    sitzung.editor = ed;
    einfuegeBefehleAnmelden(ed.tiptap);
    const abAenderung = ed.beiAenderung(() => {
      // Nach dem Wechsel der Seite steht schon das neue Dokument offen, bevor Svelte diesen Editor abbaut:
      // Eine späte Änderung (etwa beim focusout im Abbau) gehört nicht zu ihm, und im Abbau darf kein Zustand ändern.
      if (untrack(() => dokumente.zustand.aktuell) !== dok) return;
      aenderungMelden();
      gliederungPlanen();
    });
    const abZustand = ed.beiZustand(() => sitzung.editorGeaendert());
    // Teilnehmer der Pforte vor dem Verlassen: offene Eingaben (Formel, Diagramm, Rohblock) kommen beim
    // Wechseln, beim Wechsel der Ansicht und vor Speichern unter ins Dokument, solange es noch offen ist; beim Löschen
    // der Seite verfallen sie. Mod+S schließt sie nicht: Getipptes, das auf eine Tipp-Pause wartet, kommt sofort ins
    // Dokument, gespeichert wird, was dort steht.
    const abVerlassen = vorVerlassenAnmelden({
      anlaesse: ['wechseln', 'ansicht', 'loeschen'],
      abschliessen: () => ed.eingabenUebernehmen(),
      verwerfen: () => ed.eingabenVerwerfen(),
      fokussieren: () => ed.eingabeFokussieren(),
    });
    const abSpeichern = vorVerlassenAnmelden({ anlaesse: ['speichern'], abschliessen: () => ed.eingabenFesthalten() });
    gliederungAktualisieren();
    const anker = sitzung.anker;
    if (anker) {
      sitzung.anker = undefined;
      requestAnimationFrame(() => springen(anker));
    }
    return () => {
      abAenderung();
      abZustand();
      abVerlassen();
      abSpeichern();
      if (sitzung.editor === ed) sitzung.editor = null;
      ed.zerstoeren();
    };
  });

  // Einzige Stelle, die den Editor-Modus setzt: folgt der Ansicht, auch wenn sie beim Öffnen erst nach dem Aufbau feststeht.
  $effect(() => {
    const ed = sitzung.editor;
    const ansicht = sitzung.ansicht;
    if (ed && ansicht !== 'quelltext') ed.setzeModus(ansicht);
  });

  // Über das Neuladen: Der Editor ist ein Feld der Seite wie die des Seitenkopfs, solange er bearbeitbar ist;
  // sein Entwurf sind die offenen Eingaben mit dem, was sie noch nicht übernommen haben. Nach dem Modus gesetzt, damit
  // ein zurückgegebener Entwurf seine Eingabe öffnen kann.
  $effect(() => {
    const ed = sitzung.editor;
    if (!ed || sitzung.ansicht !== 'bearbeiten') return;
    return untrack(() =>
      entwurfAnmelden({
        kennung: 'editor',
        lesen: () => {
          const entwuerfe = ed.eingabenEntwuerfe();
          return entwuerfe.length ? entwuerfe : null;
        },
        setzen: (entwuerfe) => ed.entwuerfeEinsetzen(entwuerfe),
        pruefen: eingabenEntwuerfePruefen,
        // Jede Eingabe trägt ihren Stand selbst (Quelle und Umfeld ihres Knotens).
        ausgang: () => null,
      }),
    );
  });

  // Fokus: Absätze außer dem mit der Schreibmarke treten zurück, solange die Regeln es sagen.
  $effect(() => {
    const dimmen = absaetzeDimmen();
    sitzung.editor?.setzeFokus?.(dimmen);
  });
</script>

<div class="editor" class:verborgen bind:this={ziel}></div>

<style>
  /* Bezugsrahmen für Ziehgriff und schwebende Menüs, die der Editor neben seinem Inhalt einhängt. */
  .editor {
    position: relative;
    min-height: 8rem;
  }
  .verborgen {
    display: none;
  }
</style>
