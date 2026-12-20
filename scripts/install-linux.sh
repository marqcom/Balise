#!/bin/sh
# Installe (ou réinstalle) la dernière version de Balise sur Linux, sans droits administrateur.
#   curl -fsSL https://raw.githubusercontent.com/marqcom/Balise/main/scripts/install-linux.sh | sh
#
# Installe la version AppImage (la seule qui se met à jour toute seule) dans ~/.local/share/balise,
# ajoute la commande « balise » et un lanceur dans le menu des applications.
# Si la bibliothèque FUSE 2 manque (Ubuntu 24.04 et suivantes, par défaut), l'AppImage est lancée
# en mode « extraction » : ça marche sans rien installer, au prix d'un démarrage un peu plus lent.
set -eu

REPO="marqcom/Balise"
DATA="${XDG_DATA_HOME:-$HOME/.local/share}"
DIR="$DATA/balise"
APPIMAGE="$DIR/Balise.AppImage"
BIN="$HOME/.local/bin"

say() { printf '%s\n' "$*"; }
fail() { printf 'Erreur : %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Linux" ] || fail "ce script est pour Linux. macOS : scripts/install-macos.sh — Windows : scripts/install-windows.ps1"
[ "$(uname -m)" = "x86_64" ] || fail "Balise n'existe pour l'instant qu'en x86_64 (ta machine : $(uname -m))."
command -v curl >/dev/null || fail "curl est nécessaire (sudo apt install curl, ou sudo dnf install curl)."

if pgrep -x balise >/dev/null 2>&1; then
  say "Balise est ouvert : quitte-le (clic droit sur son icône › Quitter complètement), puis relance cette commande."
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

if [ -n "${BALISE_ARCHIVE:-}" ]; then
  # Test d'une version pas encore publiée (AppImage déjà téléchargée).
  cp "$BALISE_ARCHIVE" "$TMP/Balise.AppImage"
  VERSION="test"
else
  say "Recherche de la dernière version de Balise…"
  curl -fsSL "https://github.com/$REPO/releases/latest/download/latest.json" -o "$TMP/latest.json" || fail "connexion à GitHub impossible"
  VERSION="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$TMP/latest.json" | head -1)"
  URL="$(grep -o '"url": *"[^"]*\.AppImage"' "$TMP/latest.json" | head -1 | sed 's/.*"\(https[^"]*\)"/\1/')"
  case "$URL" in
    "https://github.com/$REPO/releases/download/"*) ;;
    *) fail "adresse de téléchargement introuvable" ;;
  esac
  say "Téléchargement de Balise $VERSION…"
  curl -fL --progress-bar -o "$TMP/Balise.AppImage" "$URL" || fail "téléchargement impossible"
fi

mkdir -p "$DIR" "$BIN" "$DATA/applications" "$DATA/icons/hicolor/256x256/apps"
mv "$TMP/Balise.AppImage" "$APPIMAGE"
chmod +x "$APPIMAGE"

# Icône du menu des applications.
curl -fsSL "https://raw.githubusercontent.com/$REPO/main/src-tauri/icons/128x128@2x.png" \
  -o "$DATA/icons/hicolor/256x256/apps/balise.png" 2>/dev/null || true

# FUSE 2 absente : mode extraction (aucune installation système nécessaire).
FUSE=1
if ! { ldconfig -p 2>/dev/null | grep -q 'libfuse\.so\.2'; } && [ ! -e /usr/lib/x86_64-linux-gnu/libfuse.so.2 ] && [ ! -e /usr/lib64/libfuse.so.2 ]; then
  FUSE=0
fi
ENVV=""
[ "$FUSE" = 0 ] && ENVV="APPIMAGE_EXTRACT_AND_RUN=1 "

# Commande « balise ».
EXPORT=""
[ "$FUSE" = 0 ] && EXPORT="export APPIMAGE_EXTRACT_AND_RUN=1"
cat > "$BIN/balise" <<EOF
#!/bin/sh
$EXPORT
exec "$APPIMAGE" "\$@"
EOF
chmod +x "$BIN/balise"

# Lanceur dans le menu des applications.
cat > "$DATA/applications/balise.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Balise
Comment=AI coding agents, organised by project
Exec=env ${ENVV}"$APPIMAGE" %U
Icon=balise
Terminal=false
Categories=Development;Utility;
StartupWMClass=balise
EOF
command -v update-desktop-database >/dev/null && update-desktop-database "$DATA/applications" >/dev/null 2>&1 || true

say "Balise $VERSION est installé : menu des applications, ou commande « balise »."
say "Il se mettra ensuite à jour tout seul."
case ":$PATH:" in *":$BIN:"*) ;; *) say "Astuce : ajoute $BIN à ton PATH pour utiliser la commande « balise »." ;; esac
[ "$FUSE" = 0 ] && say "(FUSE 2 absente : Balise démarre en mode extraction, un peu plus lent. Pour l'accélérer : sudo apt install libfuse2t64, ou libfuse2.)"

if [ -z "${BALISE_NO_OPEN:-}" ] && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
  nohup "$BIN/balise" >/dev/null 2>&1 &
fi
