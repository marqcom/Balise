#!/bin/sh
# Installe (ou réinstalle) la dernière version de Balise sur macOS, sans avertissement de Gatekeeper.
#   curl -fsSL https://raw.githubusercontent.com/marqcom/Balise/main/scripts/install-macos.sh | bash
#
# Pourquoi ça marche : un fichier téléchargé par curl n'est pas marqué « venant d'Internet »
# (pas d'attribut de quarantaine), donc macOS ne bloque pas l'app au lancement. L'app est signée
# en ad-hoc (signature gratuite, sans compte développeur Apple) et les mises à jour suivantes
# passent par le système de mise à jour intégré, qui ne pose pas de quarantaine non plus.
set -eu

REPO="marqcom/Balise"
ASSET="Balise_universal.app.tar.gz"
URL="https://github.com/$REPO/releases/latest/download/$ASSET"

say() { printf '%s\n' "$*"; }
fail() { printf 'Erreur : %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Darwin" ] || fail "ce script est pour macOS. Windows et Linux : https://github.com/$REPO/releases/latest"

# Dossier d'installation : /Applications si on peut y écrire, sinon ~/Applications (sans mot de passe).
DEST="/Applications"
if [ ! -w "$DEST" ]; then
  DEST="$HOME/Applications"
  mkdir -p "$DEST"
fi
APP="$DEST/Balise.app"

if pgrep -xq balise; then
  say "Balise est ouvert : quitte-le (⌘Q, ou clic droit sur son icône › Quitter complètement), puis relance cette commande."
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

if [ -n "${BALISE_ARCHIVE:-}" ]; then
  # Test d'une version pas encore publiée (archive déjà téléchargée).
  cp "$BALISE_ARCHIVE" "$TMP/$ASSET"
else
  say "Téléchargement de la dernière version de Balise…"
  curl -fL --progress-bar -o "$TMP/$ASSET" "$URL" || fail "téléchargement impossible (connexion ?)"
fi
tar -xzf "$TMP/$ASSET" -C "$TMP" || fail "archive illisible"
[ -d "$TMP/Balise.app" ] || fail "Balise.app introuvable dans l'archive"

# Vérifie que le paquet est intact (signature ad-hoc).
codesign --verify --deep --strict "$TMP/Balise.app" 2>/dev/null || fail "la signature de l'app est invalide, installation annulée"

rm -rf "$APP"
mv "$TMP/Balise.app" "$APP"
# Au cas où (copie depuis un autre support) : retire tout marquage de quarantaine.
xattr -dr com.apple.quarantine "$APP" 2>/dev/null || true

VERSION="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$APP/Contents/Info.plist" 2>/dev/null || echo '?')"
say "Balise $VERSION est installé dans $DEST."
say "Il se mettra ensuite à jour tout seul."

if [ "${BALISE_NO_OPEN:-}" = "" ]; then
  open "$APP"
fi
