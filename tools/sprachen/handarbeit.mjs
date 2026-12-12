/**
 * Handarbeit für tools/sprachen/herausziehen.mjs: Stellen in src/texte, die das Werkzeug nicht selbst
 * umstellen kann (Logik in Blöcken, Hilfsfunktionen, Ausdrücke im Satz). Je Stelle:
 *   quelle    der Code vor der Umstellung (Leerraum zählt nicht); ändert ihn ein anderer Zweig, meldet das Werkzeug die
 *             Stelle, statt still Falsches zu schreiben
 *   code      der Code danach; leer heißt, die Hilfsfunktion fällt weg
 *   de        die Texte dieser Stelle im deutschen Katalog (ICU)
 *   hinweise  Hinweise für die Übersetzung
 * Schlüssel: "<bereich>:<pfad>" oder "<bereich>:function <name>". Eine neue Stelle schreibt
 * `node tools/sprachen/herausziehen.mjs --pruefen --vorlage <datei>` als Vorlage.
 */
export const HANDARBEIT = {
  'code-editor:TEXTE_SVG_PRUEFUNG.auswahl': {
    quelle: "`${name} kennt nur ${werte.join(', ')}.`",
    code: `m('TEXTE_SVG_PRUEFUNG.auswahl', { name, werte: werte.join(', ') })`,
    de: {
      'TEXTE_SVG_PRUEFUNG.auswahl': "{name} kennt nur {werte}.",
    },
    hinweise: {
      'TEXTE_SVG_PRUEFUNG.auswahl': "{name} ist ein SVG-Attribut, {werte} die erlaubten Werte",
    },
  },
  'editor-bloecke:TEXTE_BLOECKE.code.laufzeit': {
    quelle: "ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toLocaleString('de-DE', { maximumFractionDigits: 2 })} s`",
    code: `ms < 1000 ? \`\${Math.round(ms)} ms\` : \`\${zahl(ms / 1000, { maximumFractionDigits: 2 })} s\``,
  },
  'editor-medien:function datumText': {
    quelle: "export function datumText(datum: Date): string {\n  return datum.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });\n}",
    code: `export function datumText(wann: Date): string {
  return datum(wann, { day: '2-digit', month: '2-digit', year: 'numeric' });
}`,
  },
  'editor-medien:function groesseText': {
    quelle: "export function groesseText(bytes: number): string {\n  if (!Number.isFinite(bytes) || bytes < 0) return '';\n  const einheiten = ['B', 'KB', 'MB', 'GB', 'TB'];\n  let wert = bytes;\n  let stufe = 0;\n  const stellen = (w: number) => (w < 100 ? 2 : 1);\n  // Erst gerundet entscheidet sich, ob es vierstellig würde (999,96 KB wäre \"1000,0 KB\").\n  while (stufe < einheiten.length - 1 && (stufe === 0 ? wert >= 1000 : Number(wert.toFixed(stellen(wert))) >= 1000)) {\n    wert /= 1024;\n    stufe += 1;\n  }\n  if (stufe === 0) return `${Math.round(wert)} B`;\n  const n = stellen(wert);\n  const zahl = wert.toLocaleString('de-DE', { minimumFractionDigits: n, maximumFractionDigits: n, useGrouping: false });\n  return `${zahl} ${einheiten[stufe]}`;\n}",
    code: `export function groesseText(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  const einheiten = ['B', 'KB', 'MB', 'GB', 'TB'];
  let wert = bytes;
  let stufe = 0;
  const stellen = (w: number) => (w < 100 ? 2 : 1);
  // Erst gerundet entscheidet sich, ob es vierstellig würde (999,96 KB wäre "1000,0 KB").
  while (stufe < einheiten.length - 1 && (stufe === 0 ? wert >= 1000 : Number(wert.toFixed(stellen(wert))) >= 1000)) {
    wert /= 1024;
    stufe += 1;
  }
  if (stufe === 0) return \`\${Math.round(wert)} B\`;
  const n = stellen(wert);
  return \`\${zahl(wert, { minimumFractionDigits: n, maximumFractionDigits: n, useGrouping: false })} \${einheiten[stufe]}\`;
}`,
  },
  'huelle:function aufzaehlung': {
    quelle: "function aufzaehlung(teile: string[], wort: 'und' | 'oder' = 'und'): string {\n  return teile.length < 2 ? (teile[0] ?? '') : `${teile.slice(0, -1).join(', ')} ${wort} ${teile[teile.length - 1]}`;\n}",
    code: '',
  },
  'kern:function oderListe': {
    quelle: "function oderListe(teile: readonly string[]): string {\n  return teile.length < 2 ? (teile[0] ?? '') : `${teile.slice(0, -1).join(', ')} oder ${teile[teile.length - 1]}`;\n}",
    code: '',
  },
  'huelle:function anzahlStricheFormen': {
    quelle: "function anzahlStricheFormen(striche: number, formen: number): string {\n  const teile = [\n    ...(striche || !formen ? [striche === 1 ? '1 Strich' : `${striche} Striche`] : []),\n    ...(formen ? [formen === 1 ? '1 Form' : `${formen} Formen`] : []),\n  ];\n  return teile.join(' und ');\n}",
    code: `function anzahlStricheFormen(striche: number, formen: number): string {
  const teile = formen ? (striche ? 'beide' : 'formen') : 'striche';
  return m('anzahlStricheFormen', { teile, striche, formen });
}`,
    de: {
      'anzahlStricheFormen': "{teile, select, formen {{formen, plural, one {# Form} other {# Formen}}} beide {{striche, plural, one {# Strich} other {# Striche}} und {formen, plural, one {# Form} other {# Formen}}} other {{striche, plural, one {# Strich} other {# Striche}}}}",
    },
    hinweise: {
      'anzahlStricheFormen': "Was auf der Schreibseite kopiert oder eingefügt wurde: Striche (Handschrift) und Formen; folgt \"kopiert\" oder \"eingefügt\"",
    },
  },
  'huelle:function dauerText': {
    quelle: "function dauerText(stunden: number, minuten: number): string {\n  const teile = [\n    ...(stunden ? [stunden === 1 ? '1 Stunde' : `${stunden} Stunden`] : []),\n    ...(minuten || !stunden ? [minuten === 1 ? '1 Minute' : `${minuten} Minuten`] : []),\n  ];\n  return teile.join(' ');\n}",
    code: `function dauerText(stunden: number, minuten: number): string {
  const teile = stunden ? (minuten ? 'beide' : 'stunden') : 'minuten';
  return m('dauerText', { teile, stunden, minuten });
}`,
    de: {
      'dauerText': "{teile, select, stunden {{stunden, plural, one {# Stunde} other {# Stunden}}} beide {{stunden, plural, one {# Stunde} other {# Stunden}} {minuten, plural, one {# Minute} other {# Minuten}}} other {{minuten, plural, one {# Minute} other {# Minuten}}}}",
    },
    hinweise: {
      'dauerText': "Dauer, etwa die Lesezeit einer Seite",
    },
  },
  'huelle:T.app.mitZentral': {
    quelle: "`Was du ${ORT.hier} anlegst, siehst du nur hier. Was unter ${aufzaehlung(namen)} liegt, siehst du auf allen Geräten.`",
    code: `m('T.app.mitZentral', { hier: ORT.hier, namen: liste(namen) })`,
    de: {
      'T.app.mitZentral': "Was du {hier} anlegst, siehst du nur hier. Was unter {namen} liegt, siehst du auf allen Geräten.",
    },
    hinweise: {
      'T.app.mitZentral': "{hier} ist \"in diesem Browser\" oder \"auf diesem Rechner\", {namen} eine Aufzählung von Speichern wie \"Cloud und NAS\"",
    },
  },
  'huelle:T.start.zentralBereichText': {
    quelle: "`Legst du ihn unter ${aufzaehlung(namen, 'oder')} an, siehst du ihn auf allen Geräten.`",
    code: `m('T.start.zentralBereichText', { namen: liste(namen, 'oder') })`,
    de: {
      'T.start.zentralBereichText': "Legst du ihn unter {namen} an, siehst du ihn auf allen Geräten.",
    },
    hinweise: {
      'T.start.zentralBereichText': "\"ihn\" ist der neue Bereich (workspace); {namen} eine Auswahl von Speichern wie \"Cloud oder NAS\"",
    },
  },
  'huelle:T.bereichPapierkorb.umfang': {
    quelle: "(u: { seiten: number; dateien: number; ordner: number }, groesse: string) => {\n      const teile = [\n        u.seiten > 0 ? (u.seiten === 1 ? '1 Seite' : `${u.seiten} Seiten`) : '',\n        u.dateien > 0 ? (u.dateien === 1 ? '1 Datei' : `${u.dateien} Dateien`) : '',\n        u.ordner > 0 ? (u.ordner === 1 ? '1 Ordner' : `${u.ordner} Ordner`) : '',\n      ].filter(Boolean);\n      return teile.length === 0 ? 'leer' : `${teile.join(', ')}, ${groesse}`;\n    }",
    code: `(u: { seiten: number; dateien: number; ordner: number }, groesse: string) => {
      const teile = [
        u.seiten > 0 ? m('T.bereichPapierkorb.umfangSeiten', { n: u.seiten }) : '',
        u.dateien > 0 ? m('T.bereichPapierkorb.umfangDateien', { n: u.dateien }) : '',
        u.ordner > 0 ? m('T.bereichPapierkorb.umfangOrdner', { n: u.ordner }) : '',
      ].filter(Boolean);
      return teile.length === 0 ? m('T.bereichPapierkorb.umfangLeer') : m('T.bereichPapierkorb.umfang', { teile: teile.join(', '), groesse });
    }`,
    de: {
      'T.bereichPapierkorb.umfangSeiten': "{n, plural, one {# Seite} other {# Seiten}}",
      'T.bereichPapierkorb.umfangDateien': "{n, plural, one {# Datei} other {# Dateien}}",
      'T.bereichPapierkorb.umfangOrdner': "{n, plural, one {# Ordner} other {# Ordner}}",
      'T.bereichPapierkorb.umfangLeer': "leer",
      'T.bereichPapierkorb.umfang': "{teile}, {groesse}",
    },
    hinweise: {
      'T.bereichPapierkorb.umfang': "Umfang eines Bereichs: {teile} ist eine Aufzählung wie \"3 Seiten, 2 Dateien\", {groesse} eine Größe wie \"1,2 MB\"",
    },
  },
  'huelle:T.bereichPapierkorb.ungesendet': {
    quelle: "`${ORT.hier.charAt(0).toUpperCase()}${ORT.hier.slice(1)} gibt es noch Änderungen, die nicht gesendet sind. Den Bereich kannst du erst in den Papierkorb legen, wenn sie angekommen sind.`",
    code: `m('T.bereichPapierkorb.ungesendet', { hierAmAnfang: ORT.hier.charAt(0).toUpperCase() + ORT.hier.slice(1) })`,
    de: {
      'T.bereichPapierkorb.ungesendet': "{hierAmAnfang} gibt es noch Änderungen, die nicht gesendet sind. Den Bereich kannst du erst in den Papierkorb legen, wenn sie angekommen sind.",
    },
    hinweise: {
      'T.bereichPapierkorb.ungesendet': "{hierAmAnfang} ist \"In diesem Browser\" oder \"Auf diesem Rechner\" mit großem Anfang",
    },
  },
  'huelle:T.speichern.sicherungFolgt': {
    quelle: "`Noch ohne Ort. Sobald du etwas änderst, sichert MarkdownCraft das Dokument ${ort.charAt(0).toLowerCase()}${ort.slice(1)}.`",
    code: `m('T.speichern.sicherungFolgt', { ort: ort.charAt(0).toLowerCase() + ort.slice(1) })`,
    de: {
      'T.speichern.sicherungFolgt': "Noch ohne Ort. Sobald du etwas änderst, sichert MarkdownCraft das Dokument {ort}.",
    },
    hinweise: {
      'T.speichern.sicherungFolgt': "{ort} ist \"in diesem Browser\" oder \"auf diesem Rechner\"",
    },
  },
  'huelle:T.handschrift.stapelText': {
    quelle: "(n: number, andere = 0) => {\n      const weitere = andere === 1 ? '1 weitere Datei' : `${andere} weitere Dateien`;\n      if (n === 0) return andere === 0 ? 'Der Stapel ist leer, sein Ordner kommt in den Papierkorb.' : `Sein Ordner kommt mit ${weitere} in den Papierkorb.`;\n      const blaetter = n === 1 ? 'Sein Blatt' : `Alle ${n} Blätter`;\n      return andere === 0\n        ? `${blaetter} ${n === 1 ? 'kommt' : 'kommen'} mit dem Ordner in den Papierkorb.`\n        : `${blaetter} und ${weitere} kommen mit dem Ordner in den Papierkorb.`;\n    }",
    code: `(n: number, andere = 0) => m('T.handschrift.stapelText', { fall: n === 0 ? (andere === 0 ? 'leer' : 'nurAndere') : andere === 0 ? 'blaetter' : 'beide', n, andere })`,
    de: {
      'T.handschrift.stapelText': "{fall, select, leer {Der Stapel ist leer, sein Ordner kommt in den Papierkorb.} nurAndere {Sein Ordner kommt mit {andere, plural, one {# weitere Datei} other {# weitere Dateien}} in den Papierkorb.} blaetter {{n, plural, one {Sein Blatt kommt} other {Alle # Blätter kommen}} mit dem Ordner in den Papierkorb.} other {{n, plural, one {Sein Blatt} other {Alle # Blätter}} und {andere, plural, one {# weitere Datei} other {# weitere Dateien}} kommen mit dem Ordner in den Papierkorb.}}",
    },
    hinweise: {
      'T.handschrift.stapelText': "Rückfrage, bevor ein Stapel (stack) von Blättern (sheets) in den Papierkorb kommt; {n} Blätter, {andere} weitere Dateien im Ordner des Stapels",
    },
  },
  'huelle:T.handschrift.heftText': {
    quelle: "(n: number, andere = 0) => {\n      const weitere = andere === 1 ? '1 weitere Datei' : `${andere} weitere Dateien`;\n      if (n === 0) return andere === 0 ? 'Das Heft hat keine Seiten. Nur sein Ordner kommt in den Papierkorb.' : `Das Heft hat keine Seiten. Sein Ordner kommt mit ${weitere} in den Papierkorb.`;\n      const seiten = n === 1 ? 'Die Seite' : `Alle ${n} Seiten`;\n      return andere === 0 ? `${seiten} ${n === 1 ? 'kommt' : 'kommen'} mit in den Papierkorb.` : `${seiten} und ${weitere} kommen mit in den Papierkorb.`;\n    }",
    code: `(n: number, andere = 0) => m('T.handschrift.heftText', { fall: n === 0 ? (andere === 0 ? 'leer' : 'nurAndere') : andere === 0 ? 'seiten' : 'beide', n, andere })`,
    de: {
      'T.handschrift.heftText': "{fall, select, leer {Das Heft hat keine Seiten. Nur sein Ordner kommt in den Papierkorb.} nurAndere {Das Heft hat keine Seiten. Sein Ordner kommt mit {andere, plural, one {# weitere Datei} other {# weitere Dateien}} in den Papierkorb.} seiten {{n, plural, one {Die Seite kommt} other {Alle # Seiten kommen}} mit in den Papierkorb.} other {{n, plural, one {Die Seite} other {Alle # Seiten}} und {andere, plural, one {# weitere Datei} other {# weitere Dateien}} kommen mit in den Papierkorb.}}",
    },
    hinweise: {
      'T.handschrift.heftText': "Rückfrage, bevor ein Heft (notebook) in den Papierkorb kommt; {n} Seiten, {andere} weitere Dateien im Ordner des Hefts",
    },
  },
  'huelle:T.schreibseite.kopiert': {
    quelle: "`${anzahlStricheFormen(striche, formen)} kopiert`",
    code: `m('T.schreibseite.kopiert', { anzahl: anzahlStricheFormen(striche, formen) })`,
    de: {
      'T.schreibseite.kopiert': "{anzahl} kopiert",
    },
    hinweise: {
      'T.schreibseite.kopiert': "{anzahl} ist etwa \"3 Striche und 1 Form\"",
    },
  },
  'huelle:T.schreibseite.eingefuegt': {
    quelle: "`${anzahlStricheFormen(striche, formen)} eingefügt`",
    code: `m('T.schreibseite.eingefuegt', { anzahl: anzahlStricheFormen(striche, formen) })`,
    de: {
      'T.schreibseite.eingefuegt': "{anzahl} eingefügt",
    },
    hinweise: {
      'T.schreibseite.eingefuegt': "{anzahl} ist etwa \"3 Striche und 1 Form\"",
    },
  },
  'huelle:T.schreibseite.formName': {
    quelle: "f.art === 'ellipse' && f.kasten && Math.abs(f.kasten.breite - f.kasten.hoehe) >= 0.5 ? 'Ellipse' : ({ linie: 'Linie', pfeil: 'Pfeil', rechteck: 'Rechteck', ellipse: 'Kreis', dreieck: 'Dreieck' } as Record<string, string>)[f.art] ?? 'Form'",
    code: `f.art === 'ellipse' && f.kasten && Math.abs(f.kasten.breite - f.kasten.hoehe) >= 0.5 ? m('T.schreibseite.formEllipse') : m('T.schreibseite.formName', { art: f.art })`,
    de: {
      'T.schreibseite.formEllipse': "Ellipse",
      'T.schreibseite.formName': "{art, select, linie {Linie} pfeil {Pfeil} rechteck {Rechteck} ellipse {Kreis} dreieck {Dreieck} other {Form}}",
    },
    hinweise: {
      'T.schreibseite.formName': "Name einer gezeichneten Form",
      'T.schreibseite.formEllipse': "Name einer gezeichneten Form",
    },
  },
  'huelle:T.kopf.seitenmenueMit': {
    quelle: "`Seitenmenü: ${zustand.join(', ')}`",
    code: `m('T.kopf.seitenmenueMit', { zustand: zustand.join(', ') })`,
    de: {
      'T.kopf.seitenmenueMit': "Seitenmenü: {zustand}",
    },
    hinweise: {
      'T.kopf.seitenmenueMit': "Beschriftung der Taste für das Menü der Seite; {zustand} nennt, was gerade an ist",
    },
  },
  'huelle:T.netz.ueberlappt': {
    quelle: "`In ${datei} hat deine Änderung ${stellen === 1 ? 'an 1 Stelle' : `an ${stellen} Stellen`} die eines anderen Geräts überschrieben. ` +\n      (ort ? `Den Stand des anderen Geräts findest du im Papierkorb von ${speicher} (${ort}).` : 'Den Stand des anderen Geräts konnte MarkdownCraft nicht sichern.')",
    code: `m('T.netz.ueberlappt', { datei, stellen, speicher, ort: ort ?? '', hatOrt: Boolean(ort) })`,
    de: {
      'T.netz.ueberlappt': "In {datei} hat deine Änderung {stellen, plural, one {an # Stelle} other {an # Stellen}} die eines anderen Geräts überschrieben. {hatOrt, select, true {Den Stand des anderen Geräts findest du im Papierkorb von {speicher} ({ort}).} other {Den Stand des anderen Geräts konnte MarkdownCraft nicht sichern.}}",
    },
  },
  'huelle:T.schreibfeld.pauseWert': {
    quelle: "`${(ms / 1000).toLocaleString('de-DE')} s`",
    code: `m('T.schreibfeld.pauseWert', { sekunden: zahl(ms / 1000) })`,
    de: {
      'T.schreibfeld.pauseWert': "{sekunden} s",
    },
  },
  'huelle:T.einstellungen.sekunden': {
    quelle: "`${(ms / 1000).toLocaleString('de-DE')} s`",
    code: `m('T.einstellungen.sekunden', { sekunden: zahl(ms / 1000) })`,
    de: {
      'T.einstellungen.sekunden': "{sekunden} s",
    },
  },
  'huelle:T.netzbild.nichtBereit': {
    quelle: "`Bei der Seite speichern geht gerade nicht. ${meldung}`.trim()",
    code: `m('T.netzbild.nichtBereit', { meldung }).trim()`,
    de: {
      'T.netzbild.nichtBereit': "Bei der Seite speichern geht gerade nicht. {meldung}",
    },
    hinweise: {
      'T.netzbild.nichtBereit': "{meldung} ist ein weiterer Satz mit dem Grund oder leer",
    },
  },
  'huelle:T.formelStift.nichtBereit': {
    quelle: "`Die Handschrift-Erkennung ist gerade nicht bereit. ${meldung}`.trim()",
    code: `m('T.formelStift.nichtBereit', { meldung }).trim()`,
    de: {
      'T.formelStift.nichtBereit': "Die Handschrift-Erkennung ist gerade nicht bereit. {meldung}",
    },
    hinweise: {
      'T.formelStift.nichtBereit': "{meldung} ist ein weiterer Satz mit dem Grund oder leer",
    },
  },
  'huelle:T.status.lesezeit': {
    quelle: "`${dauerText(stunden, minuten)} Lesezeit`",
    code: `m('T.status.lesezeit', { dauer: dauerText(stunden, minuten) })`,
    de: {
      'T.status.lesezeit': "{dauer} Lesezeit",
    },
    hinweise: {
      'T.status.lesezeit': "Statusleiste unter dem Text; {dauer} etwa \"5 Minuten\"",
    },
  },
  'huelle:T.tabs.seiteWeg': {
    quelle: "namen.length === 1\n        ? `Die Seite \"${namen[0]}\" gibt es nicht mehr, darum ist ihr Tab zu.`\n        : `${namen.length} Seiten gibt es nicht mehr, darum sind ihre Tabs zu.`",
    code: `m('T.tabs.seiteWeg', { n: namen.length, name: namen[0] })`,
    de: {
      'T.tabs.seiteWeg': "{n, plural, one {Die Seite \"{name}\" gibt es nicht mehr, darum ist ihr Tab zu.} other {# Seiten gibt es nicht mehr, darum sind ihre Tabs zu.}}",
    },
  },
  'kern:KERN_TEXTE.externGesperrt': {
    quelle: "`${schema ? `Diesen Link öffnet MarkdownCraft nicht, weil er mit \"${schema}:\" beginnt.` : 'Diesen Link öffnet MarkdownCraft nicht, weil ihm die Art fehlt, etwa \"https:\".'} Nach außen öffnet MarkdownCraft nur Links mit ${oderListe(erlaubt)}.`",
    code: `m('KERN_TEXTE.externGesperrt', { hatSchema: Boolean(schema), schema: schema ?? '', erlaubt: liste(erlaubt, 'oder') })`,
    de: {
      'KERN_TEXTE.externGesperrt': "{hatSchema, select, true {Diesen Link öffnet MarkdownCraft nicht, weil er mit \"{schema}:\" beginnt.} other {Diesen Link öffnet MarkdownCraft nicht, weil ihm die Art fehlt, etwa \"https:\".}} Nach außen öffnet MarkdownCraft nur Links mit {erlaubt}.",
    },
    hinweise: {
      'KERN_TEXTE.externGesperrt': "{schema} ist der Anfang eines Links wie \"mailto\", {erlaubt} eine Aufzählung wie \"https:, mailto: oder tel:\"",
    },
  },
  'tauri:function wartezeit': {
    quelle: "function wartezeit(sekunden?: number): string {\n  if (!sekunden || sekunden <= 0) return 'ein paar Minuten';\n  if (sekunden >= 90) return `${Math.ceil(sekunden / 60)} Minuten`;\n  return sekunden === 1 ? '1 Sekunde' : `${sekunden} Sekunden`;\n}",
    code: `function wartezeit(sekunden?: number): string {
  if (!sekunden || sekunden <= 0) return m('wartezeit.unbestimmt');
  if (sekunden >= 90) return m('wartezeit.minuten', { n: Math.ceil(sekunden / 60) });
  return m('wartezeit.sekunden', { n: sekunden });
}`,
    de: {
      'wartezeit.unbestimmt': "ein paar Minuten",
      'wartezeit.minuten': "{n, plural, one {# Minute} other {# Minuten}}",
      'wartezeit.sekunden': "{n, plural, one {# Sekunde} other {# Sekunden}}",
    },
    hinweise: {
      'wartezeit.unbestimmt': "Steht in \"Versuch es in {wartezeit} noch einmal\"",
    },
  },
  'tauri:zuViele': {
    quelle: "`Zu viele Versuche. Versuch es in ${wartezeit(sekunden)} noch einmal.`",
    code: `m('zuViele', { wartezeit: wartezeit(sekunden) })`,
    de: {
      'zuViele': "Zu viele Versuche. Versuch es in {wartezeit} noch einmal.",
    },
    hinweise: {
      'zuViele': "{wartezeit} etwa \"5 Minuten\" oder \"ein paar Minuten\"",
    },
  },
  'tauri:TAURI_TEXTE.cloud.geraetVorschlag': {
    quelle: "rechner.trim() ? `MarkdownCraft auf ${rechner.trim()}` : 'MarkdownCraft'",
    code: `m('TAURI_TEXTE.cloud.geraetVorschlag', { hatRechner: Boolean(rechner.trim()), rechner: rechner.trim() })`,
    de: {
      'TAURI_TEXTE.cloud.geraetVorschlag': "{hatRechner, select, true {MarkdownCraft auf {rechner}} other {MarkdownCraft}}",
    },
    hinweise: {
      'TAURI_TEXTE.cloud.geraetVorschlag': "Vorschlag für den Namen des Geräts; MarkdownCraft ist der Name der App, {rechner} der Name des Rechners",
    },
  },
};
