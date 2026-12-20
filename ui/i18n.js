/* ---------- Système d'exploitation ---------- */
const OS_NAME = /Mac/.test(navigator.platform || navigator.userAgent) ? 'macOS' : /Linux|X11/.test(navigator.userAgent) ? 'Linux' : 'Windows';
const IS_MAC = OS_NAME === 'macOS';
/** Séparateur de chemins du système (« \\ » sous Windows, « / » ailleurs). */
const SEP = OS_NAME === 'Windows' ? '\\' : '/';
/** Touche de commande : ⌘ sur macOS, Ctrl ailleurs. */
const modKey = (e) => (IS_MAC ? e.metaKey : e.ctrlKey);
/** Libellés de raccourcis à la mode Mac : « Ctrl+Maj+B » → « ⌘⇧B ». */
function macKeys(s) {
  return String(s).replace(/Ctrl ?\+? ?(Maj|Shift) ?\+? ?/g, '⌘⇧').replace(/Ctrl ?\+? ?/g, '⌘').replace(/Alt ?\+ ?/g, '⌥');
}
document.documentElement.classList.add('os-' + OS_NAME.toLowerCase());

/* ============================================================ langues
   Le texte source est en français ; il sert de clé. Les autres langues sont des dictionnaires
   { "texte français": "translation" } remplis par les fichiers ui/i18n/<langue>/*.js.
   - tr('Texte')                         → texte traduit
   - tr('Bonjour {name}', { name })      → variables entre accolades (déjà échappées par l'appelant)
   - trn(n, '{n} projet', '{n} projets') → pluriel ({n} est remplacé par le nombre)
   - data-i18n / data-i18n-tip / data-i18n-ph dans le HTML statique, appliqués par applyI18n(). */
const I18N = {
  lang: 'fr',
  locale: 'fr-FR',
  dict: { en: {} },
  /** Langues proposées dans les réglages. */
  langs: [['fr', 'Français'], ['en', 'English']],
};
/** Langue du système : français si l'OS est en français, sinon anglais. */
function systemLang() {
  const l = String((navigator.languages && navigator.languages[0]) || navigator.language || 'en').toLowerCase();
  return l.startsWith('fr') ? 'fr' : 'en';
}
function setLang(choice) {
  const lang = choice && I18N.langs.some(([k]) => k === choice) ? choice : systemLang();
  I18N.lang = lang;
  I18N.locale = lang === 'fr' ? 'fr-FR' : (navigator.language && !navigator.language.toLowerCase().startsWith('fr') ? navigator.language : 'en-US');
  document.documentElement.lang = lang;
  try { localStorage.setItem('deck.lang', JSON.stringify(choice || '')); } catch (e) {}
  return lang;
}
function tr(fr, vars) {
  let s = I18N.lang === 'fr' ? fr : ((I18N.dict[I18N.lang] || {})[fr] ?? fr);
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return IS_MAC ? macKeys(s) : s;
}
function trn(n, one, many, vars) {
  return tr(Math.abs(n) >= 2 ? many : one, { n, ...(vars || {}) });
}
function applyI18n(root = document) {
  if (IS_MAC) root.querySelectorAll('kbd').forEach((e) => { e.textContent = macKeys(e.textContent); });
  root.querySelectorAll('[data-i18n]').forEach((e) => { e.textContent = tr(e.dataset.i18n); });
  root.querySelectorAll('[data-i18n-tip]').forEach((e) => { e.dataset.tip = tr(e.dataset.i18nTip); });
  root.querySelectorAll('[data-i18n-ph]').forEach((e) => { e.placeholder = tr(e.dataset.i18nPh); });
  root.querySelectorAll('[data-i18n-title]').forEach((e) => { e.title = tr(e.dataset.i18nTitle); });
}
// Langue appliquée au plus tôt (avant le premier rendu) d'après le dernier choix connu.
(function () { let c = ''; try { c = JSON.parse(localStorage.getItem('deck.lang')) || ''; } catch (e) {} setLang(c); })();

/** Markdown → HTML nettoyé : tout texte venant d'une IA, d'un fichier ou d'une archive passe par ici
 *  (aucun script, aucun gestionnaire d'événement, aucun lien javascript:). */
function mdSafe(src) {
  return DOMPurify.sanitize(marked.parse(String(src || '')), { USE_PROFILES: { html: true }, FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe'], FORBID_ATTR: ['style'] });
}

/** SVG produit par Mermaid → nettoyé avant insertion. Mermaid (securityLevel « strict ») filtre déjà
 *  les libellés ; ceci est une seconde barrière, car la source du schéma vient de l'IA. */
function svgSafe(svgText) {
  return DOMPurify.sanitize(String(svgText || ''), { ADD_TAGS: ['foreignObject'], HTML_INTEGRATION_POINTS: { foreignobject: true }, FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'button'] });
}

/** La connexion intégrée garde son nom d'origine en données ; on l'affiche dans la langue courante. */
function localProviders(list) {
  return (list || []).map((p) => (p.id === 'claude' && ['Abonnement Claude', 'Claude subscription'].includes(p.name) ? { ...p, name: tr('Abonnement Claude') } : p));
}
