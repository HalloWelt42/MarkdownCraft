// MarkdownCraft: die eine Vorlage für das PDF. Sie setzt das Druckdokument aus /dokument.json (Modell in
// src/pdf/modell.ts); Bilder, Diagramme und Formeln liegen als eigene Dateien daneben (Pfade im Dokument). Jeder
// Ort, der ein PDF erzeugt (Browser, App, Dienst), nimmt genau diese Datei. Alle Werte kommen aus dem Dokument:
// Seitenbild, Farben und Schriften (aus src/themen), Texte (aus src/texte).

#let dok = json("/dokument.json")
#let seite = dok.seite
#let gestaltung = dok.gestaltung
#let texte = dok.texte

/// Farbe nach ihrem Namen in src/themen; Unbekanntes in Textfarbe.
#let farbe(name) = rgb(gestaltung.farben.at(name, default: gestaltung.farben.text))
#let mm(wert) = wert * 1mm

// Dokument, Satzspiegel, Grundschrift ---------------------------------------------------------------------------

#set document(
  title: dok.meta.titel,
  author: dok.meta.autoren,
  keywords: dok.meta.schlagwoerter,
  description: dok.meta.beschreibung,
)

#set text(
  lang: dok.meta.sprache,
  font: (gestaltung.schriften.text, gestaltung.schriften.ersatz),
  size: seite.schriftgroesse * 1pt,
  fill: farbe("text"),
  hyphenate: true,
  costs: (widow: 100%, orphan: 100%),
)
#set par(
  justify: seite.blocksatz,
  linebreaks: "optimized",
  leading: gestaltung.durchschuss * 1em,
  spacing: gestaltung.absatzabstand * 1em,
)
#set strong(delta: 200)
#set underline(offset: 0.15em, stroke: 0.06em)

// Kopf ab Seite 2: Titel links, laufende Überschrift (Ebene 1 oder 2) rechts, also die, die oben auf der Seite gilt:
// eine Überschrift ganz oben auf der Seite, sonst die letzte davor. Fuß: "Seite x von y".
// Je Seite wird nur die nächste Überschrift nach dem Kopf und die letzte davor vermessen, nie alle: Bei 500 Seiten
// kostete das Vermessen aller Überschriften auf jeder Seite die Hälfte der Zeit und rund 2 GB Speicher.
#let kopfzeile = context {
  if here().page() > 1 {
    let ebenen = heading.where(level: 1).or(heading.where(level: 2))
    let oben = (mm(seite.raender.oben) + 2em).to-absolute()
    let danach = query(ebenen.after(here()))
    let naechste = if danach.len() > 0 { danach.first() }
    let am-anfang = naechste != none and naechste.location().page() == here().page() and naechste.location().position().y < oben
    let davor = query(ebenen.before(here()))
    let laufend = if am-anfang { naechste } else if davor.len() > 0 { davor.last() }
    set text(size: 0.8em, fill: farbe("text-gedimmt"), hyphenate: false)
    set par(justify: false)
    grid(
      columns: (1fr, auto),
      column-gutter: 2em,
      dok.meta.titel, if laufend != none { laufend.body },
    )
  }
}

#let fusszeile = context {
  if seite.seitenzahlen {
    let nummer = counter(page).get().first()
    let gesamt = counter(page).final().first()
    set text(size: 0.8em, fill: farbe("text-gedimmt"))
    align(center, texte.seitenzahl.replace("{seite}", str(nummer)).replace("{gesamt}", str(gesamt)))
  }
}

#set page(
  paper: seite.papier,
  flipped: seite.quer,
  margin: (
    top: mm(seite.raender.oben),
    bottom: mm(seite.raender.unten),
    left: mm(seite.raender.seiten),
    right: mm(seite.raender.seiten),
  ),
  header: kopfzeile,
  footer: fusszeile,
)

// Elemente ------------------------------------------------------------------------------------------------------

#let ueberschrift-groesse = (1.55em, 1.3em, 1.12em, 1em, 1em, 1em)
#show heading: it => {
  set text(size: ueberschrift-groesse.at(it.level - 1), weight: 600, hyphenate: false)
  set par(justify: false)
  block(above: 1.5em, below: 0.75em, sticky: true, it.body)
}
#show title: set text(size: 2em, weight: 600, hyphenate: false)
#show title: set par(justify: false)
#show title: set block(below: 1.1em)
#show link: set text(fill: farbe("link"))
#show link: underline
#set footnote.entry(separator: line(length: 30%, stroke: 0.5pt + farbe("linie-stark")))
#show footnote.entry: set text(size: 0.85em)
#show footnote.entry: set par(justify: false)
#show outline.entry.where(level: 1): set text(weight: 600)
#show quote.where(block: true): it => block(
  inset: (left: 1em, y: 0.15em),
  stroke: (left: 2pt + farbe("linie-stark")),
  text(fill: farbe("text-gedimmt"), it.body),
)
#show raw: set text(font: gestaltung.schriften.code, size: 0.88em, hyphenate: false)
#show math.equation: set text(font: gestaltung.schriften.mathe)
#show math.equation.where(block: true): set block(breakable: true)
#set table(stroke: 0.5pt + farbe("linie-stark"), inset: (x: 0.45em, y: 0.35em))
#set table.cell(breakable: false)
#show table.cell: set par(justify: false, spacing: 0.6em)
#show figure.caption: set text(size: 0.9em, fill: farbe("text-gedimmt"))
#set list(indent: 0.2em, body-indent: 0.5em, marker: ([•], [–], [•], [–]))
#set enum(indent: 0.2em, body-indent: 0.5em)

// Bausteine -----------------------------------------------------------------------------------------------------

/// Code im Text auf seiner Fläche; ist er markiert, gibt die Markierung die Fläche.
#let code-im-text(t) = box(
  fill: if "mark" in t { none } else { farbe("flaeche-code") },
  inset: (x: 0.2em),
  outset: (y: 0.15em),
  radius: 1.5pt,
  raw(t.text),
)

/// Ein Lauf Text mit seinen Auszeichnungen. Code liegt innen, die anderen Auszeichnungen um ihn.
#let lauf(t) = {
  let s = t.at("s", default: ())
  let c = if "code" in s { code-im-text(t) } else { text(t.text) }
  if "fett" in s { c = strong(c) }
  if "kursiv" in s { c = emph(c) }
  if "durch" in s { c = strike(c) }
  if "unter" in s { c = underline(c) }
  if "hoch" in s { c = super(c) }
  if "tief" in s { c = sub(c) }
  if "farbe" in t { c = text(fill: farbe(t.farbe), c) }
  if "mark" in t { c = highlight(fill: farbe(t.mark), c) }
  c
}

#let status(k) = box(
  fill: farbe("mark-" + k.farbe),
  inset: (x: 0.35em, y: 0.1em),
  outset: (y: 0.1em),
  radius: 2pt,
  text(size: 0.78em, weight: 600, fill: farbe("farbe-" + k.farbe), tracking: 0.03em, hyphenate: false, k.text),
)

/// Kästchen einer Aufgabe; erledigt mit Haken. Gezeichnet, nicht aus einer Schrift.
#let kaestchen(erledigt) = box(
  width: 0.8em,
  height: 0.8em,
  baseline: 0.05em,
  stroke: 0.7pt + farbe("text-gedimmt"),
  radius: 1.5pt,
  if erledigt {
    place(dx: 0.14em, dy: 0.42em, curve(
      stroke: (paint: farbe("text"), thickness: 1.1pt, cap: "round", join: "round"),
      curve.move((0em, 0em)),
      curve.line((0.17em, 0.18em)),
      curve.line((0.52em, -0.25em)),
    ))
  },
)

#let ausrichtung(wert) = if wert == "right" { right } else if wert == "center" { center } else { left }

/// Passt zu Breites (lange abgesetzte Formeln) in die Satzbreite ein, verkleinert und ganz.
#let einpassen(inhalt) = layout(platz => {
  let breite = measure(inhalt).width
  if breite > platz.width { scale(x: platz.width / breite * 100%, y: platz.width / breite * 100%, reflow: true, inhalt) } else {
    inhalt
  }
})

/// Setzt einen Knoten des Druckdokuments (Block oder Teil eines Absatzes).
#let setze(k) = {
  let alle(liste) = for teil in liste { setze(teil) }
  let art = k.art
  if art == "text" {
    lauf(k)
  } else if art == "umbruch" {
    linebreak()
  } else if art == "link" {
    // Ziel: Überschrift, Adresse oder der Eintrag im Glossar. Ein Verweis über einen Begriff ist eine Fundstelle.
    let ziel = if "anker" in k { label(k.anker) } else if "adresse" in k { k.adresse } else { label("kt-begriff-" + k.begriff) }
    let verweis = link(ziel, alle(k.inhalt))
    if "begriff" in k { [#verweis#label("kt-fund-" + k.begriff)] } else { verweis }
  } else if art == "fussnote" {
    if k.erste { [#footnote(alle(k.inhalt))#label("kt-fussnote-" + k.id)] } else {
      footnote(label("kt-fussnote-" + k.id))
    }
  } else if art == "status" {
    status(k)
  } else if art == "formel" {
    if k.ersatz {
      if k.block {
        block(width: 100%, fill: farbe("flaeche-code"), inset: 0.6em, radius: 2pt, raw(k.latex, block: true))
      } else { raw(k.latex) }
    } else if k.block { einpassen(include k.datei) } else { include k.datei }
  } else if art == "bild" {
    box(image(k.datei, height: 1.2em, alt: k.alt))
  } else if art == "absatz" {
    let inhalt = alle(k.inhalt)
    if k.ausrichtung == "justify" { par(justify: true, inhalt) } else if k.ausrichtung in ("center", "right") {
      align(ausrichtung(k.ausrichtung), par(justify: false, inhalt))
    } else { par(inhalt) }
  } else if art == "ueberschrift" {
    // Lesezeichen wie das Verzeichnis: Ebene 1 bis 3 (Prüfliste Nr. 10).
    let h = heading(level: k.ebene, bookmarked: k.ebene <= 3, alle(k.inhalt))
    if k.anker != none { [#h#label(k.anker)] } else { h }
  } else if art == "liste" {
    if k.aufgaben {
      list(marker: none, body-indent: 0em, ..k.punkte.map(p => list.item(grid(
        columns: (1.3em, 1fr),
        kaestchen(p.erledigt), alle(p.inhalt),
      ))))
    } else if k.geordnet {
      enum(start: k.start, ..k.punkte.map(p => enum.item(alle(p.inhalt))))
    } else {
      list(..k.punkte.map(p => list.item(alle(p.inhalt))))
    }
  } else if art == "zitat" {
    quote(block: true, alle(k.inhalt))
  } else if art == "hinweis" {
    block(
      width: 100%,
      breakable: not k.ungeteilt,
      fill: farbe("box-" + k.typ + "-flaeche"),
      stroke: (left: 2.5pt + farbe("box-" + k.typ)),
      inset: (x: 0.9em, y: 0.7em),
      radius: 2pt,
      {
        block(below: 0.6em, sticky: true, text(weight: 600, fill: farbe("box-" + k.typ), k.titel))
        alle(k.inhalt)
      },
    )
  } else if art == "aufklapper" {
    block(width: 100%, breakable: not k.ungeteilt, inset: (left: 0.9em), stroke: (left: 1pt + farbe("linie-stark")), {
      // Titel als Überschrift: im Verzeichnis, als Lesezeichen und als Sprungziel wie jede Überschrift.
      if k.at("ebene", default: none) != none {
        let h = heading(level: k.ebene, bookmarked: k.ebene <= 3, alle(k.titel))
        if k.anker != none { [#h#label(k.anker)] } else { h }
      } else {
        block(below: 0.6em, sticky: true, strong(alle(k.titel)))
      }
      alle(k.inhalt)
    })
  } else if art == "spalten" {
    grid(columns: k.breiten.map(b => b * 1fr), column-gutter: 1.5em, ..k.spalten.map(s => alle(s)))
  } else if art == "code" {
    block(width: 100%, fill: farbe("flaeche-code"), inset: (x: 0.8em, y: 0.65em), radius: 2pt, breakable: true, {
      set text(font: gestaltung.schriften.code, size: 0.85em, hyphenate: false)
      set par(justify: false, leading: 0.5em)
      for l in k.laeufe {
        let t = text(l.text)
        if "farbe" in l { t = text(fill: farbe(l.farbe), t) }
        if l.at("kursiv", default: false) { t = emph(t) }
        if l.at("fett", default: false) { t = strong(t) }
        t
      }
    })
  } else if art == "tabelle" {
    let zelle(z) = table.cell(
      colspan: z.colspan,
      rowspan: z.rowspan,
      fill: if "flaeche" in z { farbe(z.flaeche) } else { none },
      align: ausrichtung(z.ausrichtung),
      if z.kopf { strong(alle(z.inhalt)) } else { alle(z.inhalt) },
    )
    let teile = ()
    if k.kopfzeilen > 0 { teile.push(table.header(..k.zeilen.slice(0, k.kopfzeilen).flatten().map(zelle))) }
    teile += k.zeilen.slice(k.kopfzeilen).flatten().map(zelle)
    set text(size: k.schrift * 1em)
    table(columns: k.spalten.map(s => if s == 0 { auto } else { s * 1fr }), ..teile)
  } else if art == "abbildung" {
    let bild = image(k.datei, width: if k.breite != none { k.breite * 1% } else { 100% }, alt: k.alt)
    let platz = ausrichtung(k.ausrichtung)
    let unterschrift = k.unterschrift
    // Karte aus einem Dienst: das Bild führt zur Adresse, die unter dem Titel steht.
    if "verweis" in k {
      bild = link(k.verweis, bild)
      unterschrift = [#unterschrift \ #link(k.verweis, k.verweis)]
    }
    if unterschrift != none {
      align(platz, figure(bild, caption: unterschrift, kind: image, supplement: none, numbering: none))
    } else { align(platz, block(breakable: false, bild)) }
  } else if art == "verzeichnis" {
    outline(title: texte.inhalt, depth: 3, indent: auto)
  } else if art == "trennlinie" {
    block(above: 1em, below: 1em, line(length: 100%, stroke: 0.5pt + farbe("linie-stark")))
  } else if art == "seitenumbruch" {
    pagebreak(weak: true)
  } else if art == "vollseite" {
    // Eine Blattseite der Handschrift: eigene Seite in den Maßen des Bilds, ohne Rand, Kopf und Fuß.
    page(width: mm(k.breite), height: mm(k.hoehe), margin: 0pt, header: none, footer: none,
      image(k.datei, width: 100%, height: 100%, fit: "contain", alt: k.alt))
  } else if art == "quelltext" {
    block(width: 100%, inset: 0.6em, stroke: 0.5pt + farbe("linie"), radius: 2pt, raw(k.text, block: true))
  } else if art == "platzhalter" {
    block(width: 100%, inset: 0.8em, stroke: (paint: farbe("linie-stark"), dash: "dashed"), radius: 2pt, {
      set text(fill: farbe("text-gedimmt"))
      k.text
      if "adresse" in k {
        linebreak()
        link(k.adresse, k.adresse)
      }
    })
  }
}

#let alle(liste) = for teil in liste { setze(teil) }

/// Glossar: die Begriffe der Seite mit Beschreibung und den Seiten, auf denen sie vorkommen (Sprünge dorthin).
/// Fundstellen zählen nur vor dem Glossar, Verweise in Beschreibungen sind keine.
#let glossar(eintraege) = {
  [#heading(level: 1, bookmarked: true, texte.glossar)#label("kt-glossar")]
  for g in eintraege {
    block(width: 100%, breakable: false, below: 0.9em, {
      [#metadata(g.id)#label("kt-begriff-" + g.id)]
      strong(g.name)
      if g.beschreibung.len() > 0 { [: #alle(g.beschreibung)] }
      context {
        let orte = query(selector(label("kt-fund-" + g.id)).before(label("kt-glossar"), inclusive: false))
        let seiten = ()
        for ort in orte.map(o => o.location()) {
          let nummer = counter(page).at(ort).first()
          if seiten.all(s => s.at(1) != nummer) { seiten.push((ort, nummer)) }
        }
        if seiten.len() > 0 {
          linebreak()
          text(size: 0.88em, fill: farbe("text-gedimmt"), [#texte.fundstellen #seiten.map(((ort, nummer)) => link(ort, str(nummer))).join([, ])])
        }
      }
    })
  }
}

// Inhalt --------------------------------------------------------------------------------------------------------

#if not dok.at("ohneTitel", default: false) { title() }
#for k in dok.bloecke { setze(k) }
#if dok.glossar.len() > 0 { glossar(dok.glossar) }
