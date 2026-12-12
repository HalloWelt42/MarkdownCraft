<!-- Weitere Formate ("Mehr"): hoch- und tiefgestellt, Formel aus der Auswahl, Als Begriff anlegen, Formatierung entfernen. -->
<script lang="ts">
  import MenueEintrag from './MenueEintrag.svelte';
  import type { Editor } from '@tiptap/core';
  import { T } from '../../texte/editor-menues';
  import { formatierungEntfernen, formatNach, formelAusAuswahl, formelMoeglich, type Format } from './aktionen';
  import { alsBegriffAnlegen, begriffMoeglich } from './links';

  let {
    editor,
    fertig,
    stand = 0,
  }: {
    editor: Editor;
    fertig: () => void;
    /** Zähler der Editorzustände, damit die Liste neu bewertet wird. */
    stand?: number;
  } = $props();

  const hochTief = $derived.by(() => {
    void stand;
    return [formatNach('hochgestellt'), formatNach('tiefgestellt')].filter((f) => f.verfuegbar(editor));
  });
  const formel = $derived.by(() => {
    void stand;
    return formelMoeglich(editor);
  });

  const begriff = $derived.by(() => {
    void stand;
    return begriffMoeglich(editor);
  });

  function istAktiv(f: Format): boolean {
    void stand;
    return f.aktiv(editor);
  }

  function tun(wirkung: () => void) {
    fertig();
    wirkung();
  }
</script>

{#each hochTief as f (f.id)}
  <MenueEintrag klasse={{ aktiv: istAktiv(f) }} symbol={f.symbol} titel={f.titel} role="menuitemcheckbox" aria-checked={istAktiv(f)} onmousedown={(e) => e.preventDefault()} onclick={() => tun(() => f.umschalten(editor))} />
{/each}
{#if formel}
  <MenueEintrag symbol="fa-solid fa-square-root-variable" titel={T.format.formel} role="menuitem" onmousedown={(e) => e.preventDefault()} onclick={() => tun(() => formelAusAuswahl(editor))} />
{/if}
{#if begriff}
  <MenueEintrag symbol="fa-solid fa-tag" titel={T.link.alsBegriff} role="menuitem" onmousedown={(e) => e.preventDefault()} onclick={() => tun(() => void alsBegriffAnlegen(editor))} />
{/if}
{#if hochTief.length || formel || begriff}<hr class="kt-trenner" />{/if}
<MenueEintrag symbol="fa-solid fa-text-slash" titel={T.format.entfernen} role="menuitem" onmousedown={(e) => e.preventDefault()} onclick={() => tun(() => formatierungEntfernen(editor))} />
