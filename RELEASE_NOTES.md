**Balise 4.1.2**

- macOS: the app is now properly signed (ad-hoc) on Intel and Apple Silicon, so it can be opened. New one-line install with no security warning: `curl -fsSL https://raw.githubusercontent.com/marqcom/Balise/main/scripts/install-macos.sh | bash`
- Security: the zip library used for backups and archives is updated (zip 9), fixing a critical issue where a crafted backup file could write outside its folder. Restoring a backup from an unknown source was the only way to be exposed.
- Security: diagram library updated (Mermaid 13), which removes a low-severity issue in KaTeX.

---

- macOS : l'app est désormais signée correctement (ad-hoc) sur Intel et Apple Silicon, elle peut donc s'ouvrir. Nouvelle installation en une commande, sans avertissement de sécurité (voir le README).
- Sécurité : la bibliothèque zip des sauvegardes et archives est mise à jour (zip 9). Elle corrige une faille critique : un fichier de sauvegarde piégé pouvait écrire en dehors de son dossier. Seule la restauration d'une sauvegarde d'origine inconnue y exposait.
- Sécurité : bibliothèque de diagrammes mise à jour (Mermaid 13), ce qui retire une faille mineure de KaTeX.

Download the installer for your system below. Already installed? Balise offers the update by itself.
