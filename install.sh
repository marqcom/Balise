#!/usr/bin/env bash
# Builds Balise from source and installs it for the current user (macOS / Linux).
# Compile Balise depuis les sources et l'installe pour l'utilisateur courant (macOS / Linux).
#
#   ./install.sh            build + install
#   ./install.sh --skip-build   install the last build only
set -euo pipefail
cd "$(dirname "$0")"

say() { printf '\033[1;33m▸ %s\033[0m\n' "$*"; }
die() { printf '\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

OS="$(uname -s)"
SKIP_BUILD=0
[ "${1:-}" = "--skip-build" ] && SKIP_BUILD=1

if [ "$SKIP_BUILD" = 0 ]; then
  command -v node >/dev/null || die "Node.js 18+ is required: https://nodejs.org"
  command -v cargo >/dev/null || die "Rust is required: https://rustup.rs"
  if [ "$OS" = "Linux" ] && ! pkg-config --exists webkit2gtk-4.1 2>/dev/null; then
    die "Missing system libraries. On Debian/Ubuntu run:
  sudo apt install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libssl-dev libdbus-1-dev build-essential curl file
On Fedora:  sudo dnf install webkit2gtk4.1-devel libappindicator-gtk3-devel librsvg2-devel openssl-devel dbus-devel
On Arch:    sudo pacman -S webkit2gtk-4.1 libappindicator-gtk3 librsvg openssl base-devel"
  fi
  say "Installing JavaScript dependencies"
  npm ci --no-audit --no-fund
  node scripts/vendor.mjs >/dev/null
  say "Building (first build takes a few minutes)"
  if [ "$OS" = "Darwin" ]; then
    npx tauri build --bundles app
  else
    npx tauri build --no-bundle
  fi
fi

if [ "$OS" = "Darwin" ]; then
  APP="$(ls -d src-tauri/target/release/bundle/macos/*.app 2>/dev/null | head -1)"
  [ -n "$APP" ] || die "Build output not found (src-tauri/target/release/bundle/macos/*.app)."
  pkill -f "$HOME/Applications/Balise.app/Contents/MacOS/" 2>/dev/null || true
  mkdir -p "$HOME/Applications"
  rm -rf "$HOME/Applications/Balise.app"
  cp -R "$APP" "$HOME/Applications/Balise.app"
  say "Installed: ~/Applications/Balise.app (open it from Launchpad or Spotlight)"
else
  BIN="src-tauri/target/release/balise"
  [ -x "$BIN" ] || die "Build output not found ($BIN)."
  mkdir -p "$HOME/.local/bin" "$HOME/.local/share/applications" "$HOME/.local/share/icons/hicolor/128x128/apps"
  install -m 755 "$BIN" "$HOME/.local/bin/balise"
  install -m 644 src-tauri/icons/128x128.png "$HOME/.local/share/icons/hicolor/128x128/apps/balise.png"
  cat > "$HOME/.local/share/applications/balise.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Balise
Comment=Desktop cockpit for AI coding assistants
Exec=$HOME/.local/bin/balise
Icon=balise
Terminal=false
Categories=Development;Utility;
StartupWMClass=balise
EOF
  command -v update-desktop-database >/dev/null && update-desktop-database "$HOME/.local/share/applications" || true
  say "Installed: ~/.local/bin/balise (also in your applications menu)"
fi
