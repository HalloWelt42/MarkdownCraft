// Ohne Konsolenfenster unter Windows in der fertigen App.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    markdowncraft_lib::run();
}
