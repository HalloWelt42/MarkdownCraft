#!/usr/bin/env bash
# Mitgelieferte Zeichnungs-Anwendung (Apache-2.0) nach vendor/zeichnung/ holen. Fest gewählte, getaggte Fassung,
# nur die Webanwendung (src/main/webapp) per git sparse checkout, gekürzt auf das, was der Einbettungsmodus braucht.
# Zur Laufzeit lädt MarkdownCraft nichts aus dem Netz; geholt wird nur hier, beim Einrichten oder Ausrollen.
#
#   tools/zeichnung-holen.sh             holt nur, wenn vendor/zeichnung fehlt oder nicht zur Fassung passt
#   tools/zeichnung-holen.sh --pruefen   prüft nur (Rückgabe 0 = passt, 1 = fehlt oder weicht ab)
#   tools/zeichnung-holen.sh --neu       holt in jedem Fall neu
set -euo pipefail

# Fassung: Tag und der Commit, auf den er zeigt (ein verschobener Tag fällt so auf).
QUELLE="https://github.com/jgraph/drawio"
TAG="v32.7.10"
COMMIT="7afea0175e310a1d0ac2dad8ccc3b4ada0b01b38"

# Weggelassen (rsync-Muster relativ zu src/main/webapp; der erste passende Eintrag gilt):
# Servlets und Schlüsselplatzhalter des Servers, Seiten und Skripte fremder Anbieter, Plugins mit Fremddiensten,
# Echtzeit-Zusammenarbeit, Offline-Zwischenspeicher, Entwicklerquellen, Quelltext-Karten, Übersetzungen außer de/en.
AUSWAHL=(
  --include=/resources/dia.txt
  --include=/resources/dia_de.txt
  --exclude=/resources/*
  --exclude=/WEB-INF/
  --exclude=/META-INF/
  --exclude=/connect/
  --exclude=/teams.html
  --exclude=/onedrive3.html
  --exclude=/monday-app-association.json
  --exclude=/service-worker.js
  --exclude=/workbox-*.js
  --exclude=/js/onedrive/
  --exclude=/js/simplepeer/
  --exclude=/js/integrate.min.js
  --exclude=/js/viewer.min.js
  --exclude=/js/viewer-static.min.js
  --exclude=/js/embed.dev.js
  --exclude=/js/diagramly/
  --exclude=/js/grapheditor/
  --exclude=/mxgraph/src/
  --exclude=/plugins/nextcloud.js
  --exclude=/plugins/trello.js
  --exclude=/plugins/update.js
  --exclude=*.map
)

# Wurzel des Projekts aus dem Ort dieses Skripts (auch ohne .git, etwa im Bau eines Abbilds)
repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ziel="$repo/vendor/zeichnung"
fassung_datei="$ziel/FASSUNG"

if command -v shasum >/dev/null; then SHA=(shasum -a 256); else SHA=(sha256sum); fi

# Prüfsumme über alle Dateien (Pfad und Inhalt) außer FASSUNG.
pruefsumme_von() {
  (cd "$1" && find . -type f ! -path ./FASSUNG -print0 | LC_ALL=C sort -z | xargs -0 "${SHA[@]}") | "${SHA[@]}" | cut -d' ' -f1
}

wert() { sed -n "s/^$1=//p" "$fassung_datei" 2>/dev/null | head -n1; }

passt() {
  [ -f "$fassung_datei" ] && [ "$(wert tag)" = "$TAG" ] && [ "$(wert commit)" = "$COMMIT" ] \
    && [ "$(wert pruefsumme)" = "$(pruefsumme_von "$ziel")" ]
}

kb() { du -sk "$1" | cut -f1; }

modus="${1:-}"
case "$modus" in
  --pruefen)
    if passt; then echo "Zeichnung $TAG passt ($ziel)"; exit 0; fi
    echo "Zeichnung fehlt oder weicht von $TAG ab ($ziel)" >&2
    exit 1
    ;;
  --neu | "") ;;
  *) echo "Unbekannte Angabe: $modus (erlaubt: --pruefen, --neu)" >&2; exit 2 ;;
esac

if [ "$modus" = "" ] && passt; then
  echo "Zeichnung $TAG ist schon da und unverändert ($ziel)"
  exit 0
fi

zwischen="$(mktemp -d)"
neu="$repo/vendor/.zeichnung-neu"
# Zwischenordner und halbfertige Auswahl verschwinden auch bei einem Abbruch.
trap 'rm -rf "$zwischen" "$neu"' EXIT

echo "Hole Zeichnung $TAG (nur src/main/webapp) aus $QUELLE"
git -C "$zwischen" init -q quelle
git -C "$zwischen/quelle" remote add origin "$QUELLE"
git -C "$zwischen/quelle" sparse-checkout set --no-cone /src/main/webapp/ /LICENSE
git -C "$zwischen/quelle" fetch -q --depth 1 --filter=blob:none origin "refs/tags/$TAG"
geholt="$(git -C "$zwischen/quelle" rev-parse 'FETCH_HEAD^{commit}')"
if [ "$geholt" != "$COMMIT" ]; then
  echo "Abbruch: Tag $TAG zeigt auf $geholt statt auf $COMMIT" >&2
  exit 1
fi
git -C "$zwischen/quelle" -c advice.detachedHead=false checkout -q FETCH_HEAD

webapp="$zwischen/quelle/src/main/webapp"
vorher_kb="$(kb "$webapp")"
vorher_dateien="$(find "$webapp" -type f | wc -l | tr -d ' ')"

rm -rf "$neu"
mkdir -p "$neu"
rsync -a "${AUSWAHL[@]}" "$webapp/" "$neu/"
cp "$zwischen/quelle/LICENSE" "$neu/LICENSE"

[ -f "$neu/index.html" ] && [ -f "$neu/js/app.min.js" ] && [ -f "$neu/resources/dia_de.txt" ] \
  || { echo "Abbruch: Auswahl unvollständig (index.html, js/app.min.js, resources/dia_de.txt)" >&2; exit 1; }

nachher_kb="$(kb "$neu")"
nachher_dateien="$(find "$neu" -type f | wc -l | tr -d ' ')"
summe="$(pruefsumme_von "$neu")"
cat > "$neu/FASSUNG" <<EOF
# Mitgelieferte Zeichnungs-Anwendung, geholt mit tools/zeichnung-holen.sh. Lizenz: Apache-2.0 (LICENSE).
# Gekürzt: Server, fremde Anbieter, Fremddienste, Entwicklerquellen, Quelltext-Karten, Übersetzungen außer de/en.
quelle=$QUELLE
tag=$TAG
commit=$COMMIT
pruefsumme=$summe
dateien=$nachher_dateien
groesse_kb=$nachher_kb
groesse_vorher_kb=$vorher_kb
dateien_vorher=$vorher_dateien
EOF

rm -rf "$ziel"
mv "$neu" "$ziel"
echo "Zeichnung $TAG nach $ziel: vorher $((vorher_kb / 1024)) MB in $vorher_dateien Dateien, nachher $((nachher_kb / 1024)) MB in $nachher_dateien Dateien"
