/**
 * Texte der Desktop-App: natives Menü, Dialoge des Systems, Ablegen aufs Fenster, die Karte Cloud in den
 * Einstellungen samt Verbinden mit einem Code, Adressen und Zertifikat der Zertifizierungsstelle.
 * Befehle im Menü tragen den Titel aus dem Befehlsregister; hier stehen nur Menünamen und abweichende Menütitel.
 */
import { katalog } from '../sprachen/katalog';

/** Wortlaut aus den Katalogen src/sprachen/<sprache>/tauri.json (tools/sprachen/herausziehen.mjs). */
const { m } = katalog('tauri');

/** Wie lange man warten soll: ab 90 s in Minuten (aufgerundet), darunter in Sekunden, ohne Angabe ungefähr. */
function wartezeit(sekunden?: number): string {
  if (!sekunden || sekunden <= 0) return m('wartezeit.unbestimmt');
  if (sekunden >= 90) return m('wartezeit.minuten', { n: Math.ceil(sekunden / 60) });
  return m('wartezeit.sekunden', { n: sekunden });
}

/** Meldung der Bremse beim Verbinden (429), mit der Wartezeit aus `Retry-After`, wenn der Proxy sie nennt. */
const zuViele = (sekunden?: number): string => m('zuViele', { wartezeit: wartezeit(sekunden) });

export const TAURI_TEXTE = {
  app: m('TAURI_TEXTE.app'),
  menue: {
    ablage: m('TAURI_TEXTE.menue.ablage'),
    bearbeiten: m('TAURI_TEXTE.menue.bearbeiten'),
    ansicht: m('TAURI_TEXTE.menue.ansicht'),
    gehe: m('TAURI_TEXTE.menue.gehe'),
    fenster: m('TAURI_TEXTE.menue.fenster'),
    hilfe: m('TAURI_TEXTE.menue.hilfe'),
    einfuegen: m('TAURI_TEXTE.menue.einfuegen'),
    format: m('TAURI_TEXTE.menue.format'),
    block: m('TAURI_TEXTE.menue.block'),
    ausrichtung: m('TAURI_TEXTE.menue.ausrichtung'),
    darstellung: m('TAURI_TEXTE.menue.darstellung'),
    schrift: m('TAURI_TEXTE.menue.schrift'),
    farbschema: m('TAURI_TEXTE.menue.farbschema'),
    dichte: m('TAURI_TEXTE.menue.dichte'),
    textbreite: m('TAURI_TEXTE.menue.textbreite'),
    sprache: m('TAURI_TEXTE.menue.sprache'),
    zuletzt: m('TAURI_TEXTE.menue.zuletzt'),
    zuletztLeer: m('TAURI_TEXTE.menue.zuletztLeer'),
    ueber: m('TAURI_TEXTE.menue.ueber'),
    beenden: m('TAURI_TEXTE.menue.beenden'),
    ausblenden: m('TAURI_TEXTE.menue.ausblenden'),
    andereAusblenden: m('TAURI_TEXTE.menue.andereAusblenden'),
    alleEinblenden: m('TAURI_TEXTE.menue.alleEinblenden'),
    dienste: m('TAURI_TEXTE.menue.dienste'),
    rueckgaengig: m('TAURI_TEXTE.menue.rueckgaengig'),
    wiederholen: m('TAURI_TEXTE.menue.wiederholen'),
    ausschneiden: m('TAURI_TEXTE.menue.ausschneiden'),
    kopieren: m('TAURI_TEXTE.menue.kopieren'),
    einsetzen: m('TAURI_TEXTE.menue.einsetzen'),
    allesAuswaehlen: m('TAURI_TEXTE.menue.allesAuswaehlen'),
    minimieren: m('TAURI_TEXTE.menue.minimieren'),
    zoomen: m('TAURI_TEXTE.menue.zoomen'),
    vollbild: m('TAURI_TEXTE.menue.vollbild'),
    schliessen: m('TAURI_TEXTE.menue.schliessen'),
    nachVorne: m('TAURI_TEXTE.menue.nachVorne'),
  },
  /** Menütitel, die vom Titel im Befehlsregister abweichen (Gewohnheit der Systemmenüs). */
  menueTitel: {
    'datei.dateiOeffnen': m('TAURI_TEXTE.menueTitel.datei.dateiOeffnen'),
    'datei.ordnerOeffnen': m('TAURI_TEXTE.menueTitel.datei.ordnerOeffnen'),
    'datei.speichernUnter': m('TAURI_TEXTE.menueTitel.datei.speichernUnter'),
    'ansicht.einstellungen': m('TAURI_TEXTE.menueTitel.ansicht.einstellungen'),
  } as Record<string, string>,
  dialog: {
    ordnerWaehlen: m('TAURI_TEXTE.dialog.ordnerWaehlen'),
    dateiWaehlen: m('TAURI_TEXTE.dialog.dateiWaehlen'),
    speichernUnter: m('TAURI_TEXTE.dialog.speichernUnter'),
    /** Namen der Filter in den Dialogen (Öffnen mit allen Arten, Speichern nach der Art des Dokuments). */
    dokumente: m('TAURI_TEXTE.dialog.dokumente'),
    textdokumente: m('TAURI_TEXTE.dialog.textdokumente'),
    handschrift: m('TAURI_TEXTE.dialog.handschrift'),
  },
  ablegen: {
    ordner: m('TAURI_TEXTE.ablegen.ordner'),
    dokument: m('TAURI_TEXTE.ablegen.dokument'),
    nichtOeffenbar: m('TAURI_TEXTE.ablegen.nichtOeffenbar'),
    keineSeite: m('TAURI_TEXTE.ablegen.keineSeite'),
    ordnerOhnePfad: m('TAURI_TEXTE.ablegen.ordnerOhnePfad'),
    nurErstes: (anzahl: number) => m('TAURI_TEXTE.ablegen.nurErstes', { anzahl }),
  },
  /** Karte "Cloud" in Einstellungen > Anbindungen und der Dialog, um den die App bittet. */
  cloud: {
    titel: m('TAURI_TEXTE.cloud.titel'),
    zustand: {
      verbunden: m('TAURI_TEXTE.cloud.zustand.verbunden'),
      getrennt: m('TAURI_TEXTE.cloud.zustand.getrennt'),
      neu: m('TAURI_TEXTE.cloud.zustand.neu'),
      aus: m('TAURI_TEXTE.cloud.zustand.aus'),
    },
    hinweis: m('TAURI_TEXTE.cloud.hinweis'),
    code: m('TAURI_TEXTE.cloud.code'),
    verbinden: m('TAURI_TEXTE.cloud.verbinden'),
    verbindet: m('TAURI_TEXTE.cloud.verbindet'),
    oeffnen: m('TAURI_TEXTE.cloud.oeffnen'),
    verbunden: (konto: string, geraet: string) => m('TAURI_TEXTE.cloud.verbunden', { konto, geraet }),
    neu: m('TAURI_TEXTE.cloud.neu'),
    ohneDienst: m('TAURI_TEXTE.cloud.ohneDienst'),
    ohneCloud: m('TAURI_TEXTE.cloud.ohneCloud'),
    ohneTresor: m('TAURI_TEXTE.cloud.ohneTresor'),
    trennen: m('TAURI_TEXTE.cloud.trennen'),
    trennenFrage: {
      text: (geraet: string) => m('TAURI_TEXTE.cloud.trennenFrage.text', { geraet }),
      knopf: m('TAURI_TEXTE.cloud.trennenFrage.knopf'),
      abbrechen: m('TAURI_TEXTE.cloud.trennenFrage.abbrechen'),
    },
    getrennt: m('TAURI_TEXTE.cloud.getrennt'),
    nichtGetrennt: m('TAURI_TEXTE.cloud.nichtGetrennt'),
    meldung: m('TAURI_TEXTE.cloud.meldung'),
    dialog: m('TAURI_TEXTE.cloud.dialog'),
    geraetVorschlag: (rechner: string) => m('TAURI_TEXTE.cloud.geraetVorschlag', { hatRechner: Boolean(rechner.trim()), rechner: rechner.trim() }),
    fehler: {
      code_ungueltig: m('TAURI_TEXTE.cloud.fehler.code_ungueltig'),
      eingabe_abgelehnt: m('TAURI_TEXTE.cloud.fehler.eingabe_abgelehnt'),
      nicht_zugelassen: m('TAURI_TEXTE.cloud.fehler.nicht_zugelassen'),
      zu_viele: zuViele(),
      nicht_erreichbar: m('TAURI_TEXTE.cloud.fehler.nicht_erreichbar'),
      nicht_angeboten: m('TAURI_TEXTE.cloud.fehler.nicht_angeboten'),
      ohne_anmeldung: m('TAURI_TEXTE.cloud.fehler.ohne_anmeldung'),
      keine_cloud: m('TAURI_TEXTE.cloud.fehler.keine_cloud'),
      unverschluesselt: m('TAURI_TEXTE.cloud.fehler.unverschluesselt'),
      kein_dienst: m('TAURI_TEXTE.cloud.fehler.kein_dienst'),
      kein_tresor: m('TAURI_TEXTE.cloud.fehler.kein_tresor'),
      kein_tresor_noch_gekoppelt:
        m('TAURI_TEXTE.cloud.fehler.kein_tresor_noch_gekoppelt'),
      kein_zertifikat: m('TAURI_TEXTE.cloud.fehler.kein_zertifikat'),
      privater_schluessel: m('TAURI_TEXTE.cloud.fehler.privater_schluessel'),
      unbekannt: m('TAURI_TEXTE.cloud.fehler.unbekannt'),
    },
    warten: zuViele,
  },
  /** Abschnitt "Erweitert" der Karte: Adressen, Zertifikat, Gerätename. */
  erweitert: {
    titel: m('TAURI_TEXTE.erweitert.titel'),
    syncDienst: m('TAURI_TEXTE.erweitert.syncDienst'),
    cloud: m('TAURI_TEXTE.erweitert.cloud'),
    geraet: m('TAURI_TEXTE.erweitert.geraet'),
    platzhalter: {
      syncDienst: m('TAURI_TEXTE.erweitert.platzhalter.syncDienst'),
      cloud: m('TAURI_TEXTE.erweitert.platzhalter.cloud'),
    },
    pruefen: m('TAURI_TEXTE.erweitert.pruefen'),
    prueft: m('TAURI_TEXTE.erweitert.prueft'),
    uebernehmen: m('TAURI_TEXTE.erweitert.uebernehmen'),
    standard: m('TAURI_TEXTE.erweitert.standard'),
    ungueltig: m('TAURI_TEXTE.erweitert.ungueltig'),
    befund: {
      passt: m('TAURI_TEXTE.erweitert.befund.passt'),
      verbinden: m('TAURI_TEXTE.erweitert.befund.verbinden'),
      nicht: m('TAURI_TEXTE.erweitert.befund.nicht'),
      fremd: {
        syncDienst: m('TAURI_TEXTE.erweitert.befund.fremd.syncDienst'),
        cloud: m('TAURI_TEXTE.erweitert.befund.fremd.cloud'),
      },
      vertauscht: {
        syncDienst: (beispiel: string) =>
          m('TAURI_TEXTE.erweitert.befund.vertauscht.syncDienst', { hatBeispiel: Boolean(beispiel), beispiel }),
        cloud: (beispiel: string) =>
          m('TAURI_TEXTE.erweitert.befund.vertauscht.cloud', { hatBeispiel: Boolean(beispiel), beispiel }),
      },
    },
  },
  /** Neue Anbindungen, deren Seiten sich einbetten lassen, brauchen einen Neustart (Sicherheitsregeln der Webansicht). */
  einbettung: {
    neustart: m('TAURI_TEXTE.einbettung.neustart'),
    neustarten: m('TAURI_TEXTE.einbettung.neustarten'),
  },
  zertifizierungsstelle: {
    titel: m('TAURI_TEXTE.zertifizierungsstelle.titel'),
    quelle: {
      einstellung: m('TAURI_TEXTE.zertifizierungsstelle.quelle.einstellung'),
      vorbelegung: m('TAURI_TEXTE.zertifizierungsstelle.quelle.vorbelegung'),
      system: m('TAURI_TEXTE.zertifizierungsstelle.quelle.system'),
    },
    unlesbar: m('TAURI_TEXTE.zertifizierungsstelle.unlesbar'),
    waehlen: m('TAURI_TEXTE.zertifizierungsstelle.waehlen'),
    zuruecksetzen: m('TAURI_TEXTE.zertifizierungsstelle.zuruecksetzen'),
    dialog: m('TAURI_TEXTE.zertifizierungsstelle.dialog'),
    filter: m('TAURI_TEXTE.zertifizierungsstelle.filter'),
  },
} as const;
