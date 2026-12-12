//! Pfadprüfung: Die Oberfläche kennt nur relative POSIX-Pfade (`ordner/seite.md`, leer für die Wurzel). Hier, und nur
//! hier, werden sie zu Systempfaden innerhalb der Wurzel eines Bereichs. Nichts verlässt die Wurzel: kein `..`, kein
//! absoluter Pfad, keine Laufwerksangabe, keine symbolische Verknüpfung nach draußen.

use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};

use crate::fehler::{Ergebnis, Fehler, FehlerArt};

/// Namen, die beim Auflisten und Überwachen verborgen bleiben (wie `VERBORGENE_NAMEN` in `src/ablage/gemeinsam.ts`).
pub const VERBORGENE_NAMEN: &[&str] = &[".git", "node_modules", ".klartext"];
/// Vorsilben eigener Zwischendateien (atomares Schreiben, Umbenennen nur der Schreibweise).
pub const ZWISCHEN_VORSILBEN: &[&str] = &[".kt-schreiben-", ".kt-umbenennen-"];

fn ungueltig(rel: &str) -> Fehler {
    Fehler::neu(FehlerArt::UngueltigerName).mit_pfad(rel)
}

/// Ein einzelner Namensbestandteil: nicht leer, kein `.` oder `..`, keine Trenner, keine Laufwerksangabe.
pub fn gueltiger_name(name: &str) -> bool {
    if name.is_empty() || name.contains(['/', '\\', '\0']) {
        return false;
    }
    let mut teile = Path::new(name).components();
    matches!((teile.next(), teile.next()), (Some(Component::Normal(n)), None) if n == name)
}

/// Zerlegt einen relativen Pfad der Oberfläche in seine Namen; der leere Pfad ist die Wurzel.
pub fn teile(rel: &str) -> Ergebnis<Vec<&str>> {
    if rel.is_empty() {
        return Ok(Vec::new());
    }
    rel.split('/').map(|t| if gueltiger_name(t) { Ok(t) } else { Err(ungueltig(rel)) }).collect()
}

/// Löst einen relativen Pfad innerhalb der Wurzel auf. Die Wurzel muss kanonisch sein (`canonicalize`).
pub fn aufloesen(wurzel: &Path, rel: &str) -> Ergebnis<PathBuf> {
    let mut ziel = wurzel.to_path_buf();
    for teil in teile(rel)? {
        ziel.push(teil);
    }
    pruefe_innerhalb(wurzel, &ziel).map_err(|f| f.mit_pfad(rel))?;
    Ok(ziel)
}

/// Wie `aufloesen`, aber die Wurzel selbst ist nicht erlaubt (Verschieben, Papierkorb, Schreiben).
pub fn aufloesen_ohne_wurzel(wurzel: &Path, rel: &str) -> Ergebnis<PathBuf> {
    if rel.is_empty() {
        return Err(ungueltig(rel));
    }
    aufloesen(wurzel, rel)
}

/// Der tiefste vorhandene Vorfahr (oder das Ziel selbst) muss nach Auflösen aller Verknüpfungen in der Wurzel liegen.
/// Eine Verknüpfung, deren Ziel fehlt, gilt als Ausbruch: Schreiben würde ihr nach draußen folgen.
pub fn pruefe_innerhalb(wurzel: &Path, ziel: &Path) -> Ergebnis<()> {
    let mut stueck = ziel;
    loop {
        match stueck.canonicalize() {
            Ok(echt) if echt.starts_with(wurzel) => return Ok(()),
            Ok(_) => return Err(Fehler::neu(FehlerArt::KeineBerechtigung)),
            Err(fehler) if fehler.kind() == io::ErrorKind::NotFound => {
                if fs::symlink_metadata(stueck).is_ok() {
                    return Err(Fehler::neu(FehlerArt::KeineBerechtigung));
                }
                match stueck.parent() {
                    Some(eltern) if stueck != wurzel => stueck = eltern,
                    _ => return Err(Fehler::neu(FehlerArt::NichtGefunden)),
                }
            }
            Err(fehler) => return Err(fehler.into()),
        }
    }
}

/// Relativer POSIX-Pfad eines Systempfads unter der Wurzel; None außerhalb.
pub fn relativ(wurzel: &Path, pfad: &Path) -> Option<String> {
    let rest = pfad.strip_prefix(wurzel).ok()?;
    let mut teile = Vec::new();
    for teil in rest.components() {
        match teil {
            Component::Normal(name) => teile.push(name.to_str()?.to_owned()),
            _ => return None,
        }
    }
    Some(teile.join("/"))
}

/// Liegt der Pfad in einem verborgenen Ordner oder ist er eine eigene Zwischendatei?
pub fn ist_verborgen(rel: &str) -> bool {
    rel.split('/').any(|t| VERBORGENE_NAMEN.contains(&t) || ZWISCHEN_VORSILBEN.iter().any(|v| t.starts_with(v)))
}

/// Liegt `rel` in `ordner` oder ist es selbst (wie `liegtIn` in `src/kern/pfade.ts`)?
pub fn liegt_in(rel: &str, ordner: &str) -> bool {
    ordner.is_empty() || rel == ordner || rel.strip_prefix(ordner).is_some_and(|r| r.starts_with('/'))
}

/// Elternordner eines relativen Pfads ("" für die Wurzel) und Name.
pub fn eltern_und_name(rel: &str) -> (&str, &str) {
    match rel.rfind('/') {
        Some(i) => (&rel[..i], &rel[i + 1..]),
        None => ("", rel),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn wurzel() -> (tempfile::TempDir, PathBuf) {
        let ordner = tempfile::tempdir().unwrap();
        let echt = ordner.path().canonicalize().unwrap();
        (ordner, echt)
    }

    #[test]
    fn gueltige_pfade_liegen_in_der_wurzel() {
        let (_halt, w) = wurzel();
        assert_eq!(aufloesen(&w, "").unwrap(), w);
        assert_eq!(aufloesen(&w, "a/b c/Seite.md").unwrap(), w.join("a").join("b c").join("Seite.md"));
        assert_eq!(aufloesen(&w, "Übersicht ä.md").unwrap(), w.join("Übersicht ä.md"));
    }

    #[test]
    fn ausbrueche_und_falsche_schreibweisen_werden_abgelehnt() {
        let (_halt, w) = wurzel();
        for falsch in ["..", "../x.md", "a/../../x", "a/./b", "/etc/passwd", "a//b", "a/", "/", "a\\..\\b", "x\0y", "."] {
            let fehler = aufloesen(&w, falsch).unwrap_err();
            assert_eq!(fehler.art, FehlerArt::UngueltigerName, "{falsch:?}");
        }
        assert!(aufloesen_ohne_wurzel(&w, "").is_err());
    }

    #[cfg(windows)]
    #[test]
    fn laufwerksangaben_werden_abgelehnt() {
        let (_halt, w) = wurzel();
        assert!(aufloesen(&w, "C:").is_err());
        assert!(aufloesen(&w, "C:/Windows").is_err());
    }

    #[cfg(unix)]
    #[test]
    fn verknuepfung_nach_draussen_wird_abgelehnt() {
        let (_halt, w) = wurzel();
        let (_halt2, draussen) = wurzel();
        fs::write(draussen.join("geheim.md"), "x").unwrap();
        std::os::unix::fs::symlink(&draussen, w.join("weg")).unwrap();
        std::os::unix::fs::symlink(draussen.join("fehlt.md"), w.join("leer.md")).unwrap();
        assert_eq!(aufloesen(&w, "weg/geheim.md").unwrap_err().art, FehlerArt::KeineBerechtigung);
        assert_eq!(aufloesen(&w, "weg/neu.md").unwrap_err().art, FehlerArt::KeineBerechtigung);
        assert_eq!(aufloesen(&w, "leer.md").unwrap_err().art, FehlerArt::KeineBerechtigung);
    }

    #[cfg(unix)]
    #[test]
    fn verknuepfung_innerhalb_bleibt_erlaubt() {
        let (_halt, w) = wurzel();
        fs::create_dir(w.join("echt")).unwrap();
        std::os::unix::fs::symlink(w.join("echt"), w.join("kurz")).unwrap();
        assert!(aufloesen(&w, "kurz/neu.md").is_ok());
    }

    #[test]
    fn relative_pfade_und_verborgenes() {
        let (_halt, w) = wurzel();
        assert_eq!(relativ(&w, &w.join("a").join("b.md")).as_deref(), Some("a/b.md"));
        assert_eq!(relativ(&w, &w).as_deref(), Some(""));
        assert_eq!(relativ(&w, Path::new("/anderswo/x")), None);
        assert!(ist_verborgen(".klartext/reihenfolge.json"));
        assert!(ist_verborgen("a/.git/HEAD"));
        assert!(ist_verborgen("a/.kt-schreiben-123"));
        assert!(!ist_verborgen("a/.notiz.md"));
        assert!(liegt_in("a/b", "a") && liegt_in("a", "a") && liegt_in("x", ""));
        assert!(!liegt_in("ab", "a"));
        assert_eq!(eltern_und_name("a/b/c.md"), ("a/b", "c.md"));
        assert_eq!(eltern_und_name("c.md"), ("", "c.md"));
    }
}
