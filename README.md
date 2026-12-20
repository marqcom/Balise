<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="96" alt="Balise logo" />
</p>

<h1 align="center">Balise</h1>

<p align="center">
  <b>A desktop cockpit for AI coding assistants.</b><br/>
  Organize your work into projects, hand tasks to the AI, watch it work, see the result.<br/>
  Windows · macOS · Linux — English · Français
</p>

<p align="center">
  <a href="https://github.com/marqcom/Balise/releases/latest"><b>⬇ Download</b></a> ·
  <a href="#install">Install</a> ·
  <a href="#features">Features</a> ·
  <a href="#privacy--security">Privacy</a> ·
  <a href="#build-from-source">Build</a> ·
  <a href="#en-français">Français</a>
</p>

<p align="center">
  <img src="docs/screenshots/home.png" alt="Balise home: projects grouped in spaces, this week's tasks, machines" width="900" />
</p>

---

## What is Balise?

AI coding assistants such as **[Claude Code](https://docs.anthropic.com/en/docs/claude-code)** are powerful, but they live in a terminal: one window, one folder, no overview.
Balise wraps the **real, official CLI** in a friendly desktop app:

- every folder you work on becomes a **project**, grouped in **spaces** (clients, personal, side projects…);
- each project has a **page** with its notes, sub-projects, Git status and recent conversations, its **sessions**, a **task board** the AI can read and update, a **timeline**, its **notes** and its **files**;
- sessions open in a **chat view**: readable answers with code highlighting and diagrams, allow or refuse each action, a recap of changed files with one-click **Undo** (the classic terminal is one setting away);
- the AI can **show you things**: diagrams, mock-ups, web pages, images and documents appear in a **preview panel** next to the terminal;
- **automations** run instructions on a schedule (daily report, monitoring, tidy-up…) while Balise stays in the tray;
- one click **backs up everything** (projects, conversations, notes, organization) into a single `.zip` you can restore on any computer, any OS.

Balise does not replace the assistant and does not proxy your account: it launches the CLI you already use, on your machine, with your settings.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/chat.png" alt="Chat view: the AI edits a file and draws a flowchart in the conversation" /><br/><sub><b>Chat view</b>: readable answers, diagrams, changed files you can undo.</sub></td>
    <td width="50%"><img src="docs/screenshots/overview.png" alt="Project page with Git status, sub-project cards and the project notes" /><br/><sub><b>Project page</b>: notes, sub-projects, Git and activity at a glance.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/preview.png" alt="Project overview with an architecture diagram drawn by the AI in the preview panel" /><br/><sub><b>Preview panel</b>: the AI draws diagrams, mock-ups and pages next to your project.</sub></td>
    <td width="50%"><img src="docs/screenshots/tasks.png" alt="Kanban task board shared with the AI" /><br/><sub><b>Task board</b>: you and the AI share the same board.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/timeline.png" alt="Project timeline with milestones" /><br/><sub><b>Timeline</b>: drag bars to reschedule, milestones and due date.</sub></td>
    <td><img src="docs/screenshots/automations.png" alt="Automations page with scheduled AI tasks" /><br/><sub><b>Automations</b>: describe it in plain words, the AI sets it up.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/agents.png" alt="Reusable AI agents" /><br/><sub><b>Agents</b>: reusable roles, one click to launch.</sub></td>
    <td><img src="docs/screenshots/light.png" alt="Light theme" /><br/><sub><b>Light and dark themes</b>, your own accent color and logo.</sub></td>
  </tr>
</table>

<sub>Screenshots use fictional demo projects.</sub>

## Install

### 1. Install an AI assistant (once)

Balise drives **Claude Code** by default. Install it and sign in once:

| System | Command |
|---|---|
| macOS / Linux | `curl -fsSL https://claude.ai/install.sh \| bash` |
| Windows (PowerShell) | `irm https://claude.ai/install.ps1 \| iex` |
| Any system with Node.js 18+ | `npm install -g @anthropic-ai/claude-code` |

Then run `claude` once in a terminal to sign in (Claude Pro/Max/Team/Enterprise subscription or API key).
*No Claude account?* Balise also works with Anthropic-compatible APIs (DeepSeek, OpenRouter, Kimi, GLM, local Ollama…): add one in **Settings › Connections**.

### 2. Install Balise

Download the file for your system from the **[latest release](https://github.com/marqcom/Balise/releases/latest)**:

| System | File | How |
|---|---|---|
| **Windows 10/11** | one command, nothing to download | **Recommended**: in PowerShell, `irm https://raw.githubusercontent.com/marqcom/Balise/main/scripts/install-windows.ps1 \| iex` — installs the latest version with no SmartScreen warning, no admin rights needed. Alternative: `Balise_x.y.z_x64-setup.exe`; Balise is not code-signed yet, so SmartScreen shows *Unknown publisher*: click **More info › Run anyway**. |
| **macOS 11+** (Intel & Apple Silicon) | one command, nothing to download | **Recommended**: in Terminal, `curl -fsSL https://raw.githubusercontent.com/marqcom/Balise/main/scripts/install-macos.sh \| bash` — installs the latest version with no security warning. Alternative: `Balise_x.y.z_universal.dmg`, drag **Balise** to **Applications**; on first launch macOS blocks it (the app is not notarized by Apple): click **Done**, then **System Settings › Privacy & Security › Open Anyway**. |
| **Linux** (any distribution, x86_64) | one command, nothing to download | **Recommended**: `curl -fsSL https://raw.githubusercontent.com/marqcom/Balise/main/scripts/install-linux.sh \| sh` — installs the self-updating AppImage for your user (no `sudo`), adds a `balise` command and an app-menu entry, and works even without FUSE 2. |
| **Linux** (Ubuntu, Debian, Mint…) | `Balise_x.y.z_amd64.deb` | `sudo apt install ./Balise_x.y.z_amd64.deb` |
| **Linux** (Fedora, openSUSE…) | `Balise-x.y.z-1.x86_64.rpm` | `sudo dnf install ./Balise-x.y.z-1.x86_64.rpm` |
| **Linux** (any distribution) | `Balise_x.y.z_amd64.AppImage` | `chmod +x Balise_*.AppImage && ./Balise_*.AppImage` |

That's it. On first launch Balise finds your existing Claude Code projects and offers to import them.

> **Updates are automatic.** Balise checks for a new version at startup and every few hours, then offers to download, verify (signed updates) and install it in one click — or later, it's your call. The version and a "Check for updates" button live in Settings › About. On Linux, the AppImage updates itself; `.deb` / `.rpm` users are pointed to the new package.

> **Language**: Balise starts in French if your system is in French, and in English otherwise. Change it anytime in **Settings › Appearance › Language**; the AI then answers in that language too.

## Features

| Area | What it does |
|---|---|
| **Projects** | Spaces → projects → sub-projects, drag & drop, favorites, archive. Folders where an AI worked but that aren't organized yet show up in an *inbox* (create, attach or ignore). |
| **Chat** | Sessions shown as a conversation: Markdown, code highlighting, Mermaid diagrams and images inline. Permission modes (ask, accept edits, plan), allow/refuse each action, answer the AI's questions, changed files with **Undo**, context gauge with *Summarize*, search with Ctrl/⌘+F. Switch to the terminal in **Settings › Terminal and preview**. |
| **Terminal** | The official `claude` binary in a real terminal (ConPTY / PTY + xterm.js), multiple tabs, resume past sessions. Paste images directly (Ctrl/⌘+V). Shift+Enter = new line. |
| **Preview** | The AI gets an MCP tool (`mcp__balise__show`): HTML, Mermaid, SVG, Markdown, images, files, URLs. History per project, device frames (desktop / tablet / phone), full screen. |
| **Tasks & timeline** | Kanban board per project that the AI reads and updates (`tasks`, `task_update`, `task_add`), due dates, timeline view, "give to AI" in one click. |
| **Files** | File explorer with Git badges and diffs, open with the right app, drag files into the terminal to insert their path. |
| **Agents** | Reusable profiles (role, connection, model, tools, permission mode, first instruction), ready-made templates, import/export of `~/.claude/agents`. |
| **Automations** | Instructions run by the AI in the background (`claude -p`) on a schedule (fixed time, interval, on demand), with 3 permission levels and a run history. Describe what you want and the AI drafts it. |
| **Connections** | Claude subscription, Anthropic-compatible APIs or another CLI (Codex, Gemini…). Keys stored in the OS keychain. Real connection test. |
| **Machines & tools** | SSH hosts and keys, Git/GitHub account, MCP servers (health check), skills and plugins, all with a UI. |
| **Notes** | Optional Obsidian vault: each project can have a note the AI keeps up to date. |
| **Backup** | Full `.zip` export (projects, conversations, notes, organization) and restore without overwriting anything. Paths are rewritten for the target machine (Windows ⇄ macOS ⇄ Linux). |
| **Auto-organize** | An AI session takes stock of your spaces, projects and notes, proposes a plan, waits for your approval, then applies it. It never touches your files. |
| **Personalization** | Name, logo, accent color, light/dark theme, terminal colors, compact sidebar. |

Keyboard shortcuts use **Ctrl** on Windows/Linux and **⌘** on macOS (`Ctrl/⌘+K` command palette, `Ctrl/⌘+Shift+T` new session, `Ctrl/⌘+,` settings…).

## Privacy & security

- **No telemetry, no account, no server.** Balise only talks to the AI services *you* configure, plus GitHub to check for updates and when you use the GitHub features.
- **API keys** are stored in the system keychain (Windows Credential Manager, macOS Keychain, Secret Service on Linux). They are never written to plain files or included in backups.
- The local preview/tool server listens on `127.0.0.1` only, with random per-launch tokens; previewed pages are sandboxed.
- AI output is sanitized before display, and the app runs with a strict Content-Security-Policy.
- Deletions always go to the **Trash / Recycle Bin**, and system and home folders are protected.
- Restored backups are treated as untrusted: automations come back **paused and read-only**, agents in **ask-before-acting** mode.

Data location: `%APPDATA%\Balise` (Windows), `~/Library/Application Support/Balise` (macOS), `~/.local/share/Balise` (Linux).

Found a security issue? Please report it privately on GitHub (**Security › Report a vulnerability**) rather than in a public issue.

## Build from source

Requirements: **[Node.js 18+](https://nodejs.org)**, **[Rust](https://rustup.rs)** (stable), and on Linux the WebKitGTK libraries:

```bash
# Debian / Ubuntu
sudo apt install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libssl-dev libdbus-1-dev build-essential curl file
```

Then:

```bash
git clone https://github.com/marqcom/Balise.git
cd Balise
./install.sh                 # macOS / Linux: builds and installs for your user
```

```powershell
# Windows
git clone https://github.com/marqcom/Balise.git
cd Balise
powershell -ExecutionPolicy Bypass -File install.ps1
```

Development: `npm ci && node scripts/vendor.mjs && npx tauri dev`. Tests: `cd src-tauri && cargo test`.
Installers for all systems are built by GitHub Actions when a `v*` tag is pushed (`.github/workflows/build.yml`).

**Releasing a new version**: bump `version` in `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `package.json`, describe the changes in `RELEASE_NOTES.md` (shown in the update window; start it with `[critical]` only for a security fix that must not be postponed), push a `vX.Y.Z` tag, then publish the draft release. Every installed Balise picks it up through `latest.json`. Updates are signed: the private key lives in the repository secrets (`TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`), the public key in `tauri.conf.json`.

### How it works

- **Stack**: [Tauri 2](https://tauri.app) with a Rust backend (`src-tauri/src`) and a plain HTML/CSS/JS frontend without a bundler (`ui/`). Third-party libraries (xterm.js, marked, DOMPurify, Mermaid) are copied by `scripts/vendor.mjs`.
- Each AI session is launched with `--mcp-config` (local server `127.0.0.1:<port>/mcp/<token>/<project>`), `--allowedTools mcp__balise__…` and `--append-system-prompt-file` (project context, preview tool, note path). Nothing is written into your project folders.
- Translations: the French source strings are the keys, and English lives in `ui/i18n/en/*.js`. Adding a language means adding a folder.
- Test mode: `BALISE_DATA` (isolated data folder) and `BALISE_HOME` (fake home folder: `.ssh`, `.claude`).

Contributions are welcome. Please open an issue to discuss bigger changes first.

## License

[GPL-3.0-or-later](LICENSE). Balise is free software: you can use, study, share and modify it, and derived versions must stay free under the same license.
Claude and Claude Code are products of Anthropic. Balise is an independent project, not affiliated with Anthropic.

---

## En français

**Balise** est un poste de pilotage pour les assistants de code IA, Claude Code en tête. Tes dossiers deviennent des **projets** rangés en **espaces**. Chaque projet a sa **page** (notes, sous-projets, état Git, conversations récentes) et ses sessions, affichées en **vue chat** lisible (schémas, code coloré, fichiers modifiés annulables en un clic) ou en vrai terminal. Il a aussi un **tableau de tâches** que l'IA lit et met à jour, un planning, ses notes et ses fichiers. L'IA peut **te montrer** des schémas, des maquettes, des pages web ou des documents dans un **panneau d'aperçu**. Des **automatisations** tournent selon un planning, et une **sauvegarde complète** en un seul `.zip` se restaure sur n'importe quel ordinateur.

### Installation en 2 étapes

1. **Installer Claude Code** (une seule fois).
   - Sur Windows, dans PowerShell : `irm https://claude.ai/install.ps1 | iex`.
   - Sur macOS ou Linux : `curl -fsSL https://claude.ai/install.sh | bash`.
   - Lance ensuite `claude` une fois dans un terminal pour te connecter. Sans compte Claude, tu peux utiliser une API compatible (DeepSeek, OpenRouter, Ollama…) depuis **Réglages › Connexions**.
2. **Télécharger Balise** depuis la **[dernière version](https://github.com/marqcom/Balise/releases/latest)** :
   - **Windows** (recommandé) : dans PowerShell, `irm https://raw.githubusercontent.com/marqcom/Balise/main/scripts/install-windows.ps1 | iex`. Balise s'installe et s'ouvre, sans avertissement SmartScreen ni droits administrateur.
     Autre possibilité : `…_x64-setup.exe`. Balise n'est pas encore signé, donc SmartScreen affiche « Éditeur inconnu » : clique sur **Informations complémentaires › Exécuter quand même**.
   - **macOS** (recommandé) : dans le Terminal, `curl -fsSL https://raw.githubusercontent.com/marqcom/Balise/main/scripts/install-macos.sh | bash`. Balise s'installe et s'ouvre, sans avertissement de sécurité.
     Autre possibilité : `…_universal.dmg`, glisse Balise dans Applications. Au premier lancement, macOS le bloque (l'app n'est pas notariée par Apple) : clique sur **Terminé**, puis **Réglages Système › Confidentialité et sécurité › Ouvrir quand même**.
   - **Linux** (recommandé) : `curl -fsSL https://raw.githubusercontent.com/marqcom/Balise/main/scripts/install-linux.sh | sh`. Installe la version AppImage, qui se met à jour toute seule, sans `sudo`, avec un lanceur dans le menu des applications.
     Autres possibilités : `.deb` (Ubuntu, Debian), `.rpm` (Fedora) ou `.AppImage` (toutes les distributions). Avec `.deb` et `.rpm`, les mises à jour se téléchargent à la main.

Au premier lancement, Balise retrouve tes projets Claude Code existants et propose de les importer.

**Mises à jour automatiques** : Balise vérifie au démarrage s'il existe une nouvelle version, puis propose de la télécharger, vérifier sa signature et l'installer en un clic, ou plus tard si tu préfères. La version et le bouton « Vérifier les mises à jour » sont dans Réglages › À propos.

**Langue** : Balise démarre en français si ton système est en français, sinon en anglais. Tu peux la changer dans **Réglages › Apparence › Langue** ; l'IA répond alors aussi dans cette langue.

**Confidentialité** : Balise n'envoie aucune télémétrie et ne passe par aucun serveur intermédiaire. Les clés d'API restent dans le coffre sécurisé du système, et les suppressions passent toujours par la corbeille.

**Compiler soi-même** : installe Node.js et Rust, puis lance `./install.sh` sur macOS ou Linux, ou `install.ps1` sur Windows (voir [Build from source](#build-from-source)).

Licence : GPL-3.0 ou ultérieure.
