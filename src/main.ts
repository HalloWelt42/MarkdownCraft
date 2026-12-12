import { mount } from 'svelte';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import '@fontsource/barlow/400-italic.css';
import '@fontsource/merriweather/400.css';
import '@fontsource/merriweather/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/600.css';
import '@fortawesome/fontawesome-free/css/fontawesome.css';
import '@fortawesome/fontawesome-free/css/solid.css';
import '@fortawesome/fontawesome-free/css/regular.css';
import './themen/basis.css';
import App from './oberflaeche/App.svelte';
import { ermittleUmgebung } from './kern/umgebung';
import { vorratStarten } from './vorrat/anschluss.svelte';
import { sprache } from './sprachen/sprachen';

// Sprache der Seite: Bildschirmleser, Silbentrennung und Rechtschreibprüfung folgen der Oberfläche.
document.documentElement.lang = sprache();

mount(App, { target: document.getElementById('kt-app')! });

// Ohne Heimnetz nutzbar: Service Worker nur im Bau der Web-App, im sicheren Kontext. Das Einstiegsskript
// dieser Seite (diese Datei im Bau) sagt dem Fassungswechsel, welche Fassung die Seite ist.
if (import.meta.env.PROD && ermittleUmgebung() === 'browser' && window.isSecureContext && 'serviceWorker' in navigator) {
  void vorratStarten({ einstieg: new URL(import.meta.url).pathname });
}
