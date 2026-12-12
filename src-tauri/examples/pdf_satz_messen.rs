//! Messung des PDF-Satzes der App (Prüfliste Nr. 32): setzt ein Satzpaket wie der Befehl `pdf_setzen`, ohne
//! Oberfläche. Aufruf mit `/usr/bin/time -l` für die Speicherspitze:
//!
//!   cargo run --release --example pdf_satz_messen -- <paket> <ziel.pdf>
//!
//! Das Paket schreibt `tools/pruefen/pdf-export.mjs` aus der laufenden Oberfläche.

use std::time::Instant;

use markdowncraft_lib::pdf_satz::{paket_lesen, setzen, Satzlauf};

fn main() {
    let argumente: Vec<String> = std::env::args().skip(1).collect();
    let [paket, ziel] = argumente.as_slice() else {
        eprintln!("Aufruf: pdf_satz_messen <paket> <ziel.pdf>");
        std::process::exit(2);
    };
    let daten = std::fs::read(paket).expect("Paket lesbar");
    let anfang = Instant::now();
    let paket = paket_lesen(&daten).expect("Paket gültig");
    match setzen(paket) {
        Satzlauf::Pdf(pdf) => {
            std::fs::write(ziel, &pdf).expect("Ziel schreibbar");
            println!("{{\"ms\": {}, \"bytes\": {}}}", anfang.elapsed().as_millis(), pdf.len());
        }
        Satzlauf::Fehler(fehler) => {
            eprintln!("{}", serde_json::to_string(&fehler).unwrap_or_default());
            std::process::exit(1);
        }
    }
}
