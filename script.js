/* xdfkenny modules — unified SPA (landing + library)
 *
 * Adapted from the anime-module-library reference:
 *  - hash router (#/ + #/library), single-file app
 *  - manual dark/light theme toggle (localStorage + prefers-color-scheme)
 *  - EN/ES i18n for UI chrome (localStorage + navigator.language)
 *  - animated stat counters, debounced search, drag-to-scroll chips,
 *    multi-select app filters, skeleton + empty states, toast feedback
 *  - manifest hydration with concurrency cap + localStorage cache (TTL)
 *
 * Data model (ours): modules.json -> [{id,name,iconUrl,category,
 *   manifestUrl,sampleQuery,discontinued}] then one manifest fetch each for
 *   {sourceName,version,language,quality,streamType,description,type,
 *   supportsSora,supportsLuna,supportsShirox,supportsEclipse,...}.
 */

'use strict';

var RAW_REPO = 'https://raw.githubusercontent.com/xdfkenny/xdfkenny-Modules';
var MANIFEST_TTL = 10 * 60 * 1000;
var CONCURRENCY = 8;

/* ---------------- tiny helpers ---------------- */

function $(id) { return document.getElementById(id); }

function el(tag, className, text) {
  var node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

/* Remote favicon hosts are unreliable (dead domains, hotlink 403/ORB,
   raw.githubusercontent outages). icon-map.js maps them to snapshotted local
   files under assets/module-icons/; unmapped URLs pass through unchanged. */
function resolveIcon(url) {
  var u = String(url || '');
  var map = window.ICON_MAP;
  return (map && map[u]) ? map[u] : u;
}

function iconSvg(id) {
  return '<svg class="ico" aria-hidden="true"><use href="#ico-' +
    esc(String(id).replace(/:/g, '-')) + '"></use></svg>';
}

/* Module icon with a fallback chain. An entry may carry `iconFallbackUrl`
 * (string or array): on load error the img walks down those URLs in order
 * instead of disappearing. The chain is embedded in the <img> so the onerror
 * handler needs no per-card JS wiring. A first-letter span sits behind the
 * img in the same grid cell, so dead icons leave a letter, not a blank box. */
function cardIconImg(e, name) {
  var letter = String(name || e.name || '?').trim().charAt(0).toUpperCase();
  var chain = [];
  if (e.iconUrl) chain.push(resolveIcon(e.iconUrl));
  var fb = e.iconFallbackUrl;
  if (fb) (Array.isArray(fb) ? fb : [fb]).forEach(function (u) { if (u) chain.push(resolveIcon(u)); });
  if (!chain.length) return '<span class="card-icon-fallback" aria-hidden="true">' + esc(letter) + '</span>';
  if (chain.length === 1) {
    return '<span class="card-icon-fallback" aria-hidden="true">' + esc(letter) + '</span>' +
      '<img src="' + esc(chain[0]) + '" alt="" loading="lazy" decoding="async" onerror="this.remove()">';
  }
  return '<span class="card-icon-fallback" aria-hidden="true">' + esc(letter) + '</span>' +
    '<img src="' + esc(chain[0]) + '" data-icon-chain="' + esc(JSON.stringify(chain.slice(1))) + '" data-icon-idx="-1" alt="" loading="lazy" decoding="async" onerror="if(__iconFallback(this))this.remove()">';
}

/* Walks a card icon's fallback chain. Returns true when the icon is dead
 * for good (caller removes the element), false when it advanced to the next
 * candidate. Called from the <img>'s inline onerror handler. */
function __iconFallback(img) {
  var chain = [];
  try { chain = JSON.parse(img.getAttribute('data-icon-chain') || '[]'); } catch (e) { return true; }
  if (!chain.length) return true;
  var cur = parseInt(img.getAttribute('data-icon-idx'), 10);
  if (isNaN(cur)) cur = -1;
  var next = cur + 1;
  if (next >= chain.length) return true;
  img.setAttribute('data-icon-idx', String(next));
  img.src = chain[next];
  return false;
}

function cssEsc(s) {
  if (window.CSS && CSS.escape) return CSS.escape(s);
  return String(s).replace(/["\\]/g, '\\$&');
}

function debounce(fn, ms) {
  var timer = 0;
  return function () {
    var args = arguments, self = this;
    clearTimeout(timer);
    timer = setTimeout(function () { fn.apply(self, args); }, ms);
  };
}

function allSettled(promises) {
  if (Promise.allSettled) return Promise.allSettled(promises);
  return Promise.all(promises.map(function (p) {
    return Promise.resolve(p).then(
      function (v) { return { status: 'fulfilled', value: v }; },
      function (e) { return { status: 'rejected', reason: e }; }
    );
  }));
}

/* ---------------- theme (manual override + system) ---------------- */

var themeToggle = $('themeToggle'), themeIcon = $('themeIcon');
var mqDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function effectiveTheme() {
  var saved = null;
  try { saved = localStorage.getItem('theme'); } catch (e) { /* ignore */ }
  if (saved === 'dark' || saved === 'light') return saved;
  return (mqDark && mqDark.matches) ? 'dark' : 'light';
}

function applyTheme(th) {
  document.documentElement.dataset.theme = th;
  if (themeIcon) themeIcon.textContent = th === 'dark' ? 'light_mode' : 'dark_mode';
  if (themeToggle) themeToggle.setAttribute('aria-label', th === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', th === 'dark' ? '#06111F' : '#F6FAFF');
}

function initTheme() {
  applyTheme(effectiveTheme());
  if (themeToggle) themeToggle.addEventListener('click', function () {
    var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('theme', next); } catch (e) { /* ignore */ }
    applyTheme(next);
  });
  if (mqDark && mqDark.addEventListener) {
    mqDark.addEventListener('change', function (e) {
      var saved = null;
      try { saved = localStorage.getItem('theme'); } catch (err) { /* ignore */ }
      if (!saved) applyTheme(e.matches ? 'dark' : 'light');
    });
  }
}

/* ---------------- i18n (EN default, ES secondary) ---------------- */

var I18N = {
  en: {
    'nav.home': 'Home', 'nav.library': 'Library',
    'hero.title1': 'Every source.', 'hero.title2': 'One tap away.',
    'hero.pill.t': 'Library verified', 'hero.pill.d': 'Every module tested before it ships', 'hero.pill.time': 'now',
    'hero.sub': 'Streaming modules for anime, movies, manga and novels.',
    'hero.desc': 'Built for Sora, Luna, Shirox and Eclipse. Verified before they ship, updated when the sources change.',
    'hero.tag1': 'Clean', 'hero.tag2': 'Reusable', 'hero.tag3': 'Reliable',
    'hero.eco': 'Works with',
    'hero.art1': 'Verified modules', 'hero.art2': 'Fast sources', 'hero.art4': 'Sora · Luna · Shirox · Eclipse + more',
    'hero.note': 'Also compatible with Luna, Shirox, Eclipse and more. Every card shows which apps it supports.',
    'hero.addAll': 'Add All to Sora', 'hero.browse': 'Browse Library',
    'f.head1': 'Less hunting.', 'f.head2': 'More watching.',
    'f.intro': 'One library for every app you stream with, built so the install never gets in the way of the episode.',
    'f1.t': 'One-tap install', 'f1.d': 'Deep links straight into Sora. No copy-pasting manifest URLs.',
    'f2.t': 'Search & filters', 'f2.d': 'Filter by category, supported app, language or author in real time.',
    'f3.t': 'Always up to date', 'f3.d': 'Cards hydrate live from each manifest, so versions and languages reflect reality.',
    'flow.t1': 'Pick a module.', 'flow.t2': "It's in your app.",
    'flow.p': 'Browse the library, check the app badges, then press Add. Sora opens with the source ready to search.',
    'flow.s1.t': 'Find your source', 'flow.s1.d': 'Filter by anime, movies, manga or novels.',
    'flow.s2.t': 'Check the badges', 'flow.s2.d': 'Language, apps and last update, straight from the manifest.',
    'flow.s3.t': 'Press Add', 'flow.s3.d': 'The sora:// link installs it. No manifest URLs to copy.',
    'flow.cta': 'Browse the library',
    'stat.modules': 'Our modules', 'stat.authors': 'Authors',
    'cat.all': 'All', 'cat.anime': 'Anime', 'cat.movie': 'Movies',
    'cat.manga': 'Manga', 'cat.novel': 'Novels', 'cat.torrent': 'Torrents',
    'lib.title': 'Module Library',
    'lib.sub': 'Explore and install modular anime, manga, and stream resolution providers for Sora, Luna, and Shirox.',
    'lib.sub-note': 'You can also browse the original library at <a href="https://library.cufiy.net/library" target="_blank" rel="noopener noreferrer">cufiy.net/library</a>',
    'support.prefix': 'Need help or found a broken module?', 'support.discord': 'Join Discord', 'support.issues': 'Open a GitHub issue',
    'search.ph': 'Search modules, languages, tags...',
    'card.add': 'Add', 'card.copy': 'Copy link', 'card.by': 'by ',
    'footer.tag': 'Verified modules, updated as sources change.',
    'toast.copied': 'Manifest URL copied', 'toast.copyFail': 'Copy failed',
    'filter.saved': 'Saved', 'filter.working': 'Working only', 'sort.az': 'Name A–Z', 'sort.random': 'Surprise me',
    'status.working': 'Working', 'status.broken': 'Broken', 'status.unknown': 'Not checked',
    'status.checked': 'Checked {d}', 'detail.health': 'Health',
    'card.save': 'Save module', 'card.saved': 'Saved — click to remove',
    'toast.saved': 'Saved to your list', 'toast.unsaved': 'Removed from saved',
    'empty.saved.t': 'Nothing saved yet', 'empty.saved.d': 'Tap the star on any module card to keep it here.',
    'detail.close': 'Close', 'detail.desc': 'This manifest has no description yet.',
    'detail.install': 'Add to Sora', 'detail.copy': 'Copy manifest URL',
    'detail.save': 'Save', 'detail.saved': 'Saved ✓', 'detail.discontinued': 'Discontinued',
    'detail.category': 'Category', 'detail.stream': 'Stream type', 'detail.quality': 'Quality',
    'detail.author': 'Author', 'detail.sample': 'Try searching', 'detail.manifest': 'Manifest',
    'detail.script': 'Script', 'detail.apps': 'Works with', 'detail.viewScript': 'View scraper script',
    'detail.share': 'Copy link', 'toast.linkCopied': 'Module link copied',
    'detail.cufiyDesc': 'Verified external module from the original cufiy library. It is not bundled with this Sora package — the button opens cufiy\'s library pre-filtered to this source.',
    'detail.tested': 'Verified', 'detail.type': 'Type', 'detail.link': 'Cufiy page',
    'detail.origin': 'Origin', 'detail.cufiyOrigin': 'Original cufiy library (external)',
    'results': '{n} modules', 'results.one': '1 module',
    'lib.donate': 'Support this library and the ongoing development & maintenance of modules. Your donations help keep everything alive.',
    'lib.donate.label': 'Scan to support',
    'filter.clear': 'Clear',
    'sort.label': 'Sort', 'sort.recent': 'Recently Updated',
    'card.updated': 'Updated {d}',
    'empty.t': 'No modules found', 'empty.d': 'Try a different search or filter.',
    'state.loading': 'Loading module index…', 'state.fail': 'Could not load modules.json. Serve over HTTP or check GitHub Pages.',
    'cufiy.badge': 'Cufiy',
    'cufiy.open': 'Open in Cufiy',
    'soon.title': 'More modules coming soon',
    'soon.desc': "We're reaching out to community authors to bring more verified Sora, Luna, and Shirox modules here. Want to list your module? Open a pull request on GitHub and we'll review it.",
    'soon.cta': 'Open a PR',
    'carousel.top': 'Top picks',
    'carousel.topSub': 'Hand-picked favorites ready to install',
    'carousel.broken': 'Needs fixing',
    'carousel.brokenSub': "We're working on fixing these — you can help by ",
    'carousel.brokenCta': 'opening a PR',
    'carousel.discontinued': 'Discontinued',
    'carousel.prev': 'Scroll left',
    'carousel.next': 'Scroll right',
    'menu.filters': 'Filters',
    'menu.category': 'Category',
    'menu.status': 'Status',
    'seo.t': "xdfkenny's Sora Modules Library",
    'seo.p': "xdfkenny's sora module library is a curated collection of sora modules for streaming anime, movies, manga and novels in Sora, Luna and Shirox. Install the whole sora modules library with one tap, or pick individual modules from the grid.",
    'seo.q1.t': 'What are sora modules?',
    'seo.q1.d': 'Sora modules are lightweight JavaScript scrapers that plug streaming sources (anime, movies, manga, novels) into the Sora app (and Luna / Shirox). Every module in this library is verified before it ships: modules curated here are maintained by xdfkenny and community authors (credited on each card), while mirrored Cufiy entries credit their original library authors.',
    'seo.q2.t': 'How do I install sora modules?',
    'seo.q2.d': 'One tap: use the "Add All to Sora" button (or the Add button on any card), which opens a sora:// deep link that installs the xdfkenny sora modules library straight into the app. No copy-pasting manifest URLs.',
    'seo.q3.t': 'Does the xdfkenny sora module library work in Luna and Shirox?',
    'seo.q3.d': 'Yes. The sora modules library covers Sora, Luna, Shirox and Eclipse. Each card in the library shows which apps it supports, so you can filter by your app.',
    'seo.q4.t': 'Is the xdfkenny sora module library free?',
    'seo.q4.d': 'Yes. The sora modules library is completely free to browse and install. Optional donations help keep the xdfkenny sora module collection verified and alive.'
  },
  es: {
    'nav.home': 'Inicio', 'nav.library': 'Librería',
    'hero.title1': 'Cada fuente.', 'hero.title2': 'A un toque.',
    'hero.pill.t': 'Librería verificada', 'hero.pill.d': 'Cada módulo se prueba antes de publicarse', 'hero.pill.time': 'ahora',
    'hero.sub': 'Módulos de streaming para anime, películas, manga y novelas.',
    'hero.desc': 'Hecho para Sora, Luna, Shirox y Eclipse. Verificado antes de publicarse y actualizado cuando cambian las fuentes.',
    'hero.tag1': 'Limpio', 'hero.tag2': 'Reutilizable', 'hero.tag3': 'Fiable',
    'hero.eco': 'Compatible con',
    'hero.art1': 'Módulos verificados', 'hero.art2': 'Fuentes rápidas', 'hero.art4': 'Sora · Luna · Shirox · Eclipse + más',
    'hero.note': 'También compatible con Luna, Shirox, Eclipse y más. Cada tarjeta muestra qué apps soporta.',
    'hero.addAll': 'Agregar todo a Sora', 'hero.browse': 'Explorar librería',
    'f.head1': 'Menos buscar.', 'f.head2': 'Más ver.',
    'f.intro': 'Una librería para cada app con la que ves contenido, pensada para que instalar nunca se interponga con el episodio.',
    'f1.t': 'Instalación con un toque', 'f1.d': 'Enlaces directos a Sora. Sin copiar URLs de manifiestos.',
    'f2.t': 'Búsqueda y filtros', 'f2.d': 'Filtra por categoría, app compatible, idioma o autor en tiempo real.',
    'f3.t': 'Siempre actualizado', 'f3.d': 'Las tarjetas se actualizan en vivo desde cada manifiesto, por lo que versiones e idiomas reflejan la realidad.',
    'flow.t1': 'Elige un módulo.', 'flow.t2': 'Ya está en tu app.',
    'flow.p': 'Explora la librería, revisa las insignias de apps y pulsa Agregar. Sora se abre con la fuente lista para buscar.',
    'flow.s1.t': 'Encuentra tu fuente', 'flow.s1.d': 'Filtra por anime, películas, manga o novelas.',
    'flow.s2.t': 'Revisa las insignias', 'flow.s2.d': 'Idioma, apps y última actualización, directo del manifiesto.',
    'flow.s3.t': 'Pulsa Agregar', 'flow.s3.d': 'El enlace sora:// lo instala. Sin copiar URLs de manifiesto.',
    'flow.cta': 'Explorar la librería',
    'stat.modules': 'Nuestros módulos', 'stat.authors': 'Autores',
    'cat.all': 'Todo', 'cat.anime': 'Anime', 'cat.movie': 'Películas',
    'cat.manga': 'Manga', 'cat.novel': 'Novelas', 'cat.torrent': 'Torrents',
    'lib.title': 'Librería de módulos',
    'lib.sub': 'Explora e instala proveedores de anime, manga y streams para Sora, Luna y Shirox.',
    'lib.sub-note': 'También puedes explorar la librería original en <a href="https://library.cufiy.net/library" target="_blank" rel="noopener noreferrer">cufiy.net/library</a>',
    'support.prefix': '¿Necesitas ayuda o encontraste un módulo roto?', 'support.discord': 'Únete a Discord', 'support.issues': 'Abrir un issue en GitHub',
    'search.ph': 'Buscar módulos, idiomas, etiquetas...',
    'card.add': 'Agregar', 'card.copy': 'Copiar enlace', 'card.by': 'por ',
    'footer.tag': 'Módulos verificados, actualizados cuando cambian las fuentes.',
    'toast.copied': 'URL copiada', 'toast.copyFail': 'No se pudo copiar',
    'filter.saved': 'Guardados', 'filter.working': 'Solo funcionales', 'sort.az': 'Nombre A–Z', 'sort.random': 'Sorpréndeme',
    'status.working': 'Funciona', 'status.broken': 'Roto', 'status.unknown': 'Sin probar',
    'status.checked': 'Probado {d}', 'detail.health': 'Salud',
    'card.save': 'Guardar módulo', 'card.saved': 'Guardado — pulsa para quitar',
    'toast.saved': 'Guardado en tu lista', 'toast.unsaved': 'Quitado de guardados',
    'empty.saved.t': 'Aún no hay guardados', 'empty.saved.d': 'Pulsa la estrella en cualquier tarjeta para guardarla aquí.',
    'detail.close': 'Cerrar', 'detail.desc': 'Este manifiesto aún no tiene descripción.',
    'detail.install': 'Agregar a Sora', 'detail.copy': 'Copiar URL del manifiesto',
    'detail.save': 'Guardar', 'detail.saved': 'Guardado ✓', 'detail.discontinued': 'Descontinuado',
    'detail.category': 'Categoría', 'detail.stream': 'Tipo de stream', 'detail.quality': 'Calidad',
    'detail.author': 'Autor', 'detail.sample': 'Prueba buscar', 'detail.manifest': 'Manifiesto',
    'detail.script': 'Script', 'detail.apps': 'Compatible con', 'detail.viewScript': 'Ver script',
    'detail.share': 'Copiar enlace', 'toast.linkCopied': 'Enlace del módulo copiado',
    'detail.cufiyDesc': 'Módulo externo verificado de la librería original de cufiy. No viene incluido en este paquete de Sora — el botón abre la librería de cufiy filtrada para esta fuente.',
    'detail.tested': 'Verificado', 'detail.type': 'Tipo', 'detail.link': 'Página en Cufiy',
    'detail.origin': 'Origen', 'detail.cufiyOrigin': 'Librería original de cufiy (externa)',
    'results': '{n} módulos', 'results.one': '1 módulo',
    'lib.donate': 'Apoya esta librería y el desarrollo y mantenimiento continuo de módulos. Tus donaciones ayudan a mantener todo funcionando.',
    'lib.donate.label': 'Escanea para apoyar',
    'filter.clear': 'Limpiar',
    'sort.label': 'Ordenar', 'sort.recent': 'Actualizado recientemente',
    'card.updated': 'Actualizado {d}',
    'empty.t': 'Sin resultados', 'empty.d': 'Prueba con otra búsqueda o filtro.',
    'state.loading': 'Cargando índice…', 'state.fail': 'No se pudo cargar modules.json. Sirve por HTTP o revisa GitHub Pages.',
    'cufiy.badge': 'Cufiy',
    'cufiy.open': 'Abrir en Cufiy',
    'soon.title': 'Más módulos próximamente',
    'soon.desc': 'Estamos contactando a autores de la comunidad para traer más módulos verificados de Sora, Luna y Shirox. ¿Quieres añadir tu módulo? Abre un pull request en GitHub y lo revisamos.',
    'soon.cta': 'Abrir un PR',
    'carousel.top': 'Destacados',
    'carousel.topSub': 'Selección recomendada lista para instalar',
    'carousel.broken': 'En reparación',
    'carousel.brokenSub': 'Estamos trabajando en arreglarlos — puedes ayudar ',
    'carousel.brokenCta': 'abriendo un PR',
    'carousel.discontinued': 'Descontinuados',
    'carousel.prev': 'Desplazar a la izquierda',
    'carousel.next': 'Desplazar a la derecha',
    'menu.filters': 'Filtros',
    'menu.category': 'Categoría',
    'menu.status': 'Estado',
    'seo.t': "La librería de módulos Sora de xdfkenny",
    'seo.p': "La librería de módulos Sora de xdfkenny es una colección curada de módulos sora para anime, películas, manga y novelas en Sora, Luna y Shirox. Instala la librería completa con un toque o elige módulos individuales desde la cuadrícula.",
    'seo.q1.t': '¿Qué son los módulos sora?',
    'seo.q1.d': 'Los módulos sora son scripts JavaScript que añaden fuentes de streaming (anime, películas, manga, novelas) a la app Sora (y Luna / Shirox). Cada módulo de esta librería se verifica antes de publicarse: los módulos curados aquí los mantienen xdfkenny y autores de la comunidad (acreditados en cada tarjeta), mientras que las entradas reflejadas de Cufiy acreditan a sus autores originales.',
    'seo.q2.t': '¿Cómo instalo los módulos sora?',
    'seo.q2.d': 'Con un toque: usa el botón "Agregar todo a Sora" (o el botón Agregar de cada tarjeta), que abre un enlace sora:// e instala la librería de módulos sora de xdfkenny directamente en la app, sin copiar URLs de manifiesto.',
    'seo.q3.t': '¿La librería de módulos sora de xdfkenny funciona en Luna y Shirox?',
    'seo.q3.d': 'Sí. La librería de módulos sora cubre Sora, Luna, Shirox y Eclipse. Cada tarjeta muestra qué apps soporta, así que puedes filtrar por tu app.',
    'seo.q4.t': '¿La librería de módulos sora de xdfkenny es gratis?',
    'seo.q4.d': 'Sí. La librería de módulos sora es totalmente gratuita. Las donaciones opcionales ayudan a mantener la colección de módulos xdfkenny verificada y viva.'
  }
};
var LANG_LABELS = { en: 'EN', es: 'ES' };
var lang = 'en';
try {
  lang = localStorage.getItem('lang') ||
    (((navigator.language || 'en').slice(0, 2) in I18N) ? (navigator.language || 'en').slice(0, 2) : 'en');
} catch (e) { /* ignore */ }
if (!(lang in I18N)) lang = 'en';

function t(k, vars) {
  var s = (I18N[lang] && I18N[lang][k]) || I18N.en[k] || k;
  return String(s).replace(/\{(\w+)\}/g, function (_, v) {
    return (vars && vars[v] != null) ? vars[v] : '';
  });
}

function renderLangSwitch() {
  var w = $('langSwitch');
  if (!w) return;
  w.textContent = '';
  Object.keys(I18N).forEach(function (l) {
    var shortLabel = LANG_LABELS[l] || l.toUpperCase();
    var fullLabel = l === 'es' ? 'Español' : 'English';
    var b = el('button', 'lang-btn' + (l === lang ? ' active' : ''), shortLabel);
    b.type = 'button';
    b.dataset.lang = l;
    b.lang = l;
    b.setAttribute('aria-label', shortLabel + ' — ' + fullLabel);
    b.setAttribute('aria-pressed', l === lang ? 'true' : 'false');
      b.addEventListener('click', function () {
        lang = l;
        try { localStorage.setItem('lang', lang); } catch (e) { /* ignore */ }
        applyI18n();
        renderGrid();
      });
    w.appendChild(b);
  });
}

function applyI18n() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach(function (n) {
    n.textContent = t(n.getAttribute('data-i18n'));
  });
  document.querySelectorAll('[data-i18n-html]').forEach(function (n) {
    n.innerHTML = t(n.getAttribute('data-i18n-html'));
  });
  document.querySelectorAll('[data-i18n-ph]').forEach(function (n) {
    n.setAttribute('placeholder', t(n.getAttribute('data-i18n-ph')));
  });
  renderLangSwitch();
  updateResultCount();
}

/* ---------------- nav ---------------- */

function initNav() {
  var toggle = $('navToggle'), links = $('navLinks'), navEl = document.querySelector('.nav');
  if (toggle && links) {
    var setNavOpen = function (open, returnFocus) {
      links.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Toggle navigation');
      if (open) {
        var first = links.querySelector('.nav-link');
        if (first) first.focus();
      } else if (returnFocus) {
        toggle.focus();
      }
    };
    toggle.addEventListener('click', function () {
      setNavOpen(!links.classList.contains('open'));
    });
    links.addEventListener('click', function (ev) {
      if (ev.target.closest('.nav-link')) setNavOpen(false);
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && links.classList.contains('open')) {
        ev.preventDefault();
        setNavOpen(false, true);
      }
    });
    document.addEventListener('click', function (ev) {
      if (links.classList.contains('open') && navEl && !navEl.contains(ev.target)) setNavOpen(false);
    });
  }

  /* Floating glass bar once the page moves */
  var nav = document.querySelector('.nav');
  if (nav) {
    // hysteresis: enter at > 16px, leave at < 8px (no flicker around the threshold)
    var navScrolled = false;
    var onScroll = function () {
      var y = window.scrollY;
      if (!navScrolled && y > 16) navScrolled = true;
      else if (navScrolled && y < 8) navScrolled = false;
      nav.classList.toggle('is-scrolled', navScrolled);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }
}

/* Cursor spotlight on module cards (21st.dev / magicui pattern).
   One delegated listener, values written as CSS custom properties. */
function initCardSpotlight() {
  if (!window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var raf = 0, last = null;
  document.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    var target = e.target && e.target.closest ? e.target.closest('.card') : null;
    if (!target) return;
    last = { card: target, x: e.clientX, y: e.clientY };
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      if (!last) return;
      var r = last.card.getBoundingClientRect();
      last.card.style.setProperty('--mx', (last.x - r.left) + 'px');
      last.card.style.setProperty('--my', (last.y - r.top) + 'px');
    });
  }, { passive: true });
}

/* ---------------- hero snow ---------------- */

function makeSnow() {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var host = document.querySelector('.hero-snow');
  if (!host) return;
  for (var i = 0; i < 18; i++) {
    var f = el('span', 'snowflake');
    var size = 2 + Math.random() * 3.5;
    f.style.width = size + 'px';
    f.style.height = size + 'px';
    f.style.left = (Math.random() * 100) + '%';
    f.style.animationDuration = (9 + Math.random() * 12) + 's';
    f.style.animationDelay = (-Math.random() * 18) + 's';
    host.appendChild(f);
  }
}

/* ---------------- router (#/ + #/library) ---------------- */

var viewLanding = $('viewLanding'), viewLibrary = $('viewLibrary');

function isLibraryRoute() {
  return (location.hash || '').indexOf('#/library') === 0;
}

var BASE_TITLE = document.title;

function syncDocumentTitle() {
  var title = BASE_TITLE;
  if (isLibraryRoute()) title = 'Module Library - xdfkenny modules';
  if (detailState) {
    var titleNode = $('detailTitle');
    if (titleNode && titleNode.textContent) title = titleNode.textContent + ' - xdfkenny modules';
  }
  if (document.title !== title) document.title = title;
}

function syncNav() {
  document.querySelectorAll('[data-nav]').forEach(function (a) {
    var on = (a.getAttribute('data-nav') === 'library') === isLibraryRoute();
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

var LIB_HEAD_KEY = 'xdf.libHeadSeen.v1';
var libHeadTimer = null;

var menusWired = false;

function syncCompactFilterTitles() {
  var dot = $('filtersActiveDot');
  if (dot) {
    var hasFilter = (state.cat && state.cat !== 'all') ||
      state.savedOnly ||
      state.workingOnly ||
      Object.keys(state.apps || {}).some(function (k) { return state.apps[k]; });
    dot.hidden = !hasFilter;
  }
  if (menusWired) return;
  menusWired = true;
  var drops = Array.prototype.slice.call(document.querySelectorAll('.menu-drop'));
  drops.forEach(function (d) {
    d.addEventListener('toggle', function () {
      if (!d.open) return;
      drops.forEach(function (other) { if (other !== d) other.open = false; });
    });
  });
  document.addEventListener('click', function (ev) {
    drops.forEach(function (d) {
      if (d.open && !d.contains(ev.target)) d.open = false;
    });
  });
  var sortMenu = $('sortMenu');
  if (sortMenu) {
    sortMenu.addEventListener('click', function (ev) {
      if (ev.target.closest('button')) sortMenu.open = false;
    });
  }
}

function initLibHeadAutoHide() {
  syncCompactFilterTitles();
  var head = document.querySelector('#modules > .section-head');
  if (!head) return;
  var seen = false;
  try { seen = localStorage.getItem(LIB_HEAD_KEY) === '1'; } catch (e) { /* ignore */ }
  if (seen) {
    head.classList.add('is-dismissed');
    return;
  }
  if (libHeadTimer) return;
  libHeadTimer = setTimeout(function () {
    libHeadTimer = null;
    try { localStorage.setItem(LIB_HEAD_KEY, '1'); } catch (e) { /* ignore */ }
    head.classList.add('is-hiding');
    setTimeout(function () {
      head.classList.add('is-dismissed');
    }, 550);
  }, 10000);
}

function route() {
  var lib = isLibraryRoute();
  document.body.classList.toggle('route-library', lib);
  if (viewLanding) viewLanding.hidden = lib;
  if (viewLibrary) viewLibrary.hidden = !lib;
  syncNav();
  window.scrollTo(0, 0);
  syncDocumentTitle();
  if (lib) {
    initLibHeadAutoHide();
    bootLibrary();
    syncDetailRoute();
  } else if (detailState) {
    closeDetail({ fromHash: true });
  }
}

function focusRouteHeading() {
  if (detailState && detailModal && !detailModal.hidden) return;
  var target = isLibraryRoute() ? $('libraryTitle') : $('landingTitle');
  if (target && target.focus) {
    try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
  }
}

function initSkipLink() {
  var link = document.querySelector('.skip-link'), main = $('main');
  if (!link || !main) return;
  link.addEventListener('click', function (ev) {
    ev.preventDefault();
    if (main.focus) {
      try { main.focus({ preventScroll: true }); } catch (e) { main.focus(); }
    }
    try { main.scrollIntoView({ block: 'start' }); } catch (e) { main.scrollIntoView(); }
  });
}

window.addEventListener('hashchange', function () {
  route();
  focusRouteHeading();
});

/* ---------------- data: index + manifest cache ---------------- */

var entries = [];          // modules.json rows
var manifests = {};        // id -> manifest
var cards = {};            // id -> {card, meta, links, ver, desc}
var moduleStatus = { modules: {} }; // module-status.json -> { id: {status, lastChecked, ...} }
var statusPromise = null;
var booted = false, loading = false;
var grid = $('grid');

function cacheKey(id) { return 'xdf.manifest.' + id; }

function cacheRead(id) {
  try {
    var raw = localStorage.getItem(cacheKey(id));
    if (!raw) return null;
    var o = JSON.parse(raw);
    if (!o || !o.t || (Date.now() - o.t) > MANIFEST_TTL) return null;
    return o.m;
  } catch (e) { return null; }
}

function cacheWrite(id, m) {
  try { localStorage.setItem(cacheKey(id), JSON.stringify({ t: Date.now(), m: m })); }
  catch (e) { /* quota — ignore */ }
}

function fetchJson(url, timeoutMs) {
  if (!timeoutMs || typeof AbortController === 'undefined') {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }
  var ctrl = new AbortController();
  var timer = setTimeout(function () { ctrl.abort(); }, timeoutMs);
  return fetch(url, { cache: 'no-store', signal: ctrl.signal }).then(function (r) {
    clearTimeout(timer);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }, function (e) { clearTimeout(timer); throw e; });
}

function loadIndex() {
  return fetchJson('modules.json').catch(function () {
    return fetchJson(RAW_REPO + '/main/modules.json');
  }).then(function (data) {
    if (!data || !Array.isArray(data.modules)) throw new Error('bad index');
    return data.modules;
  });
}

var localMetaPromise = null;

/* Bundled metadata snapshot (manifest-index.json): keeps cards hydrated with
   real versions / languages / descriptions even when raw.githubusercontent.com
   is slow or unreachable. Live manifest fetches still take priority. */
function loadLocalMeta() {
  if (!localMetaPromise) {
    localMetaPromise = fetchJson('manifest-index.json')
      .catch(function () { return fetchJson(RAW_REPO + '/main/manifest-index.json'); })
      .then(function (idx) { return (idx && idx.modules) ? idx.modules : (idx || {}); })
      .catch(function () { return null; });
  }
  return localMetaPromise;
}

/* ---------------- automated health status ---------------- */

function statusEntry(id) {
  return (moduleStatus && moduleStatus.modules && moduleStatus.modules[id]) || null;
}

function statusState(id) {
  var rec = statusEntry(id);
  if (!rec) return 'unknown';
  if (rec.status === 'working' || rec.status === 'broken') return rec.status;
  return 'unknown';
}

function statusLabel(st) {
  return t(st === 'working' ? 'status.working' : st === 'broken' ? 'status.broken' : 'status.unknown');
}

function formatChecked(value) {
  if (!value) return '';
  var s = String(value);
  var m = s.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  return m ? (m[1] + ' ' + m[2] + ' UTC') : s.slice(0, 16);
}

function cufiyNormName(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function cufiyStatusEntry(name) {
  if (moduleStatus && moduleStatus.cufiy && moduleStatus.cufiy[name]) {
    return moduleStatus.cufiy[name];
  }
  // Fallback before next health-check run: match by normalized name against modules.json status.
  var key = cufiyNormName(name);
  if (key === 'onigashimapaced') key = 'onigashima';
  if (moduleStatus && moduleStatus.modules) {
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (cufiyNormName(e.name) === key || cufiyNormName(e.id) === key) {
        return moduleStatus.modules[e.id] || null;
      }
    }
  }
  return null;
}

function cufiyStatusState(name) {
  var rec = cufiyStatusEntry(name);
  if (!rec) return 'unknown';
  if (rec.status === 'working' || rec.status === 'broken') return rec.status;
  return 'unknown';
}

function renderHealthBadgeEl(el, st, rec) {
  if (!el) return;
  if (!rec) {
    el.textContent = '';
    el.removeAttribute('data-status');
    el.removeAttribute('aria-label');
    el.title = '';
    return;
  }
  var label = statusLabel(st);
  el.textContent = label;
  el.dataset.status = st;
  var checked = formatChecked(rec.lastChecked);
  var checkedText = checked ? t('status.checked', { d: checked }) : '';
  el.title = checkedText;
  el.setAttribute('aria-label', checkedText ? label + ' — ' + checkedText : label);
}

function applyStatusBadges() {
  entries.forEach(function (e) {
    var ref = cards[e.id];
    if (!ref || !ref.health) return;
    if (e.discontinued) {
      renderHealthBadgeEl(ref.health, 'unknown', null);
      return;
    }
    var rec = statusEntry(e.id);
    renderHealthBadgeEl(ref.health, statusState(e.id), rec);
  });
  for (var name in cufiyCards) {
    var cref = cufiyCards[name];
    if (!cref || !cref.health) continue;
    renderHealthBadgeEl(cref.health, cufiyStatusState(name), cufiyStatusEntry(name));
  }
}

function applyStatus() {
  applyStatusBadges();
  if (detailState && (detailState.kind === 'module' || detailState.kind === 'cufiy')) renderDetail();
  renderGrid();
}

function loadModuleStatus() {
  if (!statusPromise) {
    statusPromise = fetchJson('module-status.json')
      .catch(function () { return fetchJson(RAW_REPO + '/main/module-status.json'); })
      .then(function (data) {
        moduleStatus = (data && data.modules) ? data : { modules: {} };
        applyStatus();
        return moduleStatus;
      })
      .catch(function () { return moduleStatus; });
  }
  return statusPromise;
}

/* Signature of the fields that affect a card's rendered content — lets the
   live refresh skip re-rendering cards whose snapshot data already matches. */
function manifestSig(m) {
  m = m || {};
  var a = m.author || {};
  return JSON.stringify([m.version || '', m.language || '', m.quality || '', m.streamType || '',
    m.type || '', m.description || '', !!m.downloadSupport, m.supportsSora, m.supportsLuna,
    m.supportsShirox, m.supportsEclipse, a.name || '', a.icon || '', a.url || '', m.scriptUrl || '']);
}

function loadManifest(entry) {
  var hit = cacheRead(entry.id);
  if (hit) return Promise.resolve(hit);
  return fetchJson(entry.manifestUrl).then(function (m) {
    cacheWrite(entry.id, m);
    return m;
  }).catch(function (err) {
    return loadLocalMeta().then(function (idx) {
      var m = idx && idx[entry.id];
      if (!m) throw err;
      return m;
    });
  });
}

/* Run fn over items with at most N in flight. */
function mapLimit(items, n, fn) {
  var i = 0, inflight = 0;
  return new Promise(function (resolve) {
    var results = new Array(items.length);
    if (!items.length) return resolve(results);
    function next() {
      while (inflight < n && i < items.length) {
        (function (idx) {
          inflight++;
          Promise.resolve(fn(items[idx], idx)).then(function (v) { results[idx] = v; })
            .catch(function (e) { results[idx] = e; })
            .then(function () {
              inflight--;
              if (++done === items.length) resolve(results);
              else next();
            });
        })(i++);
      }
    }
    var done = 0;
    next();
  });
}

/* ---------------- stats ---------------- */

function countUp(node, target) {
  if (!node) return;
  if (!('requestAnimationFrame' in window) ||
      (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    node.textContent = target;
    return;
  }
  var dur = 900, start = performance.now();
  (function tick(now) {
    var p = Math.min(1, (now - start) / dur);
    node.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(tick);
  })(start);
}

function updateStats() {
  var anime = entries.filter(function (e) {
    return String(e.category || manifests[e.id]?.type || '').toLowerCase().includes('anime');
  }).length;
  var manga = entries.filter(function (e) {
    var c = String(e.category || manifests[e.id]?.type || '').toLowerCase();
    return c.includes('manga') || c === 'mangas';
  }).length;
  var authors = new Set(entries.map(function (e) {
    return (manifests[e.id] && manifests[e.id].author && manifests[e.id].author.name) || e.name;
  })).size;
  countUp($('statTotal'), entries.length);
  countUp($('statAnime'), anime);
  countUp($('statManga'), manga);
  countUp($('statAuthors'), authors);
}

/* ---------------- filters ---------------- */

var state = { q: '', cat: 'all', apps: {}, sort: '', savedOnly: false, workingOnly: false };

/* `updated` dates come from the index; "recent" sort shows newest first and
 * undated modules last. */
function updatedStamp(e) {
  var d = e.updated;
  if (!d) return 0;
  return Date.parse(d + 'T00:00:00Z') || 0;
}

function sortEntry(a, b) {
  var da = a.discontinued ? 1 : 0;
  var db = b.discontinued ? 1 : 0;
  if (da !== db) return da - db;
  if (state.sort === 'recent') {
    var d = updatedStamp(b) - updatedStamp(a);
    return d !== 0 ? d : String(b.name || '').localeCompare(String(a.name || ''));
  }
  if (state.sort === 'az') {
    return String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' });
  }
  return 0;
}

function rawCategory(entry) {
  var m = manifests[entry.id] || {};
  return String(entry.category || m.category || m.type || '').toLowerCase();
}

function matchCat(entry) {
  if (state.cat === 'all') return true;
  var c = rawCategory(entry);
  if (state.cat === 'anime') return c.includes('anime');
  if (state.cat === 'movie') return c.includes('movie') || c.includes('show') || c.includes('film');
  if (state.cat === 'manga') return c === 'mangas' || c.includes('manga');
  if (state.cat === 'novel') return c === 'novels' || c.includes('novel');
  if (state.cat === 'torrent') return c.includes('torrent') || c.includes('debrid');
  return true;
}

function matchApp(entry) {
  var active = Object.keys(state.apps).filter(function (k) { return state.apps[k]; });
  if (!active.length) return true;
  var m = manifests[entry.id];
  if (!m) return true; // not hydrated yet — don't hide
  for (var i = 0; i < active.length; i++) {
    var a = active[i];
    if (a === 'sora' && m.supportsSora === false) return false;
    if (a === 'luna' && m.supportsLuna === false) return false;
    if (a === 'shirox' && m.supportsShirox !== true) return false;
    if (a === 'eclipse' && m.supportsEclipse !== true) return false;
  }
  return true;
}

function matchSearch(entry) {
  if (!state.q) return true;
  var m = manifests[entry.id] || {};
  var authorName = (m.author && m.author.name) || entry.name;
  var hay = [entry.name, entry.id, m.sourceName, m.description, m.language, m.type, m.quality, m.streamType, authorName]
    .filter(Boolean).join(' ').toLowerCase();
  return hay.indexOf(state.q) !== -1;
}

function matchStatus(entry) {
  return !state.workingOnly || statusState(entry.id) === 'working';
}

function filtered() {
  var list = entries.filter(function (e) {
    return matchCat(e) && matchApp(e) && matchSearch(e) && matchStatus(e) && (!state.savedOnly || !!saved[e.id]);
  });
  if (state.sort) list.sort(sortEntry);
  return list;
}

function updateResultCount() {
  var n = $('resultCount');
  if (!n) return;
  var ours = entries.length ? filtered().length : 0;
  var cufiy = state.savedOnly ? 0 : cufiyMods.filter(function (m) {
    return (!state.workingOnly || cufiyStatusState(m.name) === 'working') &&
      cufiyMatchCat(m, state.cat) && cufiyMatchSearch(m, state.q);
  }).length;
  var ownText = ours === 1 ? t('results.one') : t('results', { n: ours });
  n.textContent = cufiy ? (ownText + ' + ' + cufiy + ' ' + t('cufiy.badge')) : ownText;
}

/* ---------------- cards ---------------- */

/* Language detection -> Passport Index flags (SVG <img>, renders everywhere
 * including Windows where emoji flags show as letter pairs).
 * Manifest values look like "Spanish (DUB/SUB)", "English (SUB/DUB)",
 * "Russian (HARDSUB)", "Multi (SUB/DUB)" or
 * "Asian (SUB) - Korean, Chinese, Japanese, Thai". */
var PASSPORT_FLAGS = 'assets/flags/';
var LANG_TABLE = [
  { names: ['english'], label: 'English', code: 'gb' },
  { names: ['spanish', 'español'], label: 'Spanish', code: 'es' },
  { names: ['french', 'français'], label: 'French', code: 'fr' },
  { names: ['german', 'deutsch'], label: 'German', code: 'de' },
  { names: ['italian'], label: 'Italian', code: 'it' },
  { names: ['portuguese'], label: 'Portuguese', code: 'pt' },
  { names: ['russian'], label: 'Russian', code: 'ru' },
  { names: ['ukrainian'], label: 'Ukrainian', code: 'ua' },
  { names: ['arabic'], label: 'Arabic', code: 'sa' },
  { names: ['chinese'], label: 'Chinese', code: 'cn' },
  { names: ['japanese'], label: 'Japanese', code: 'jp' },
  { names: ['korean'], label: 'Korean', code: 'kr' },
  { names: ['thai'], label: 'Thai', code: 'th' },
  { names: ['indonesian'], label: 'Indonesian', code: 'id' },
  { names: ['malay'], label: 'Malay', code: 'my' },
  { names: ['greek'], label: 'Greek', code: 'gr' },
  { names: ['polish'], label: 'Polish', code: 'pl' },
  { names: ['serbian'], label: 'Serbian', code: 'rs' },
  { names: ['turkish'], label: 'Turkish', code: 'tr' },
  { names: ['tamil'], label: 'Tamil', code: 'in' },
  { names: ['hindi'], label: 'Hindi', code: 'in' },
  { names: ['dutch'], label: 'Dutch', code: 'nl' }
];

function parseLanguage(raw) {
  var s = String(raw || '').replace(/^language\s*/i, '').trim();
  var low = s.toLowerCase();
  var qual = (s.match(/\(([^)]+)\)/) || [])[1] || '';
  qual = qual.toUpperCase();
  if (low.indexOf('multi') !== -1) {
    return { label: qual ? 'Multi (' + qual + ')' : 'Multi', codes: [], multi: true };
  }
  var found = [];
  LANG_TABLE.forEach(function (L) {
    for (var i = 0; i < L.names.length; i++) {
      if (low.indexOf(L.names[i]) !== -1) { found.push(L); break; }
    }
  });
  if (!found.length) return { label: s || '-', codes: [], multi: true };
  var label = found.map(function (L) { return L.label; }).join(' / ');
  if (qual) label += ' (' + qual + ')';
  var codes = found.map(function (L) { return L.code; })
    .filter(function (c, i, a) { return a.indexOf(c) === i; }).slice(0, 4);
  return { label: label, codes: codes, multi: false };
}

/* Manifest versions are plain semver-ish strings, but a few legacy/imported
 * entries carry placeholders like "10000000". Show those as "custom" instead
 * of "v10000000", and never double the "v" prefix. */
function formatVersion(raw) {
  var s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  if (/^v?\d{7,}$/i.test(s)) return 'custom';
  return /^v/i.test(s) ? s : 'v' + s;
}

function flagImgs(info) {
  if (!info.codes.length) {
    return '<span class="material-symbols-outlined icon-sm cufiy-globe" aria-hidden="true">language</span>';
  }
  return info.codes.map(function (c) {
    return '<img class="flag" src="' + PASSPORT_FLAGS + c + '.png" alt="' + esc(c) +
      '" loading="lazy" decoding="async" width="20" height="15" onerror="this.remove()">';
  }).join('');
}

/* Iconify icons (reference set) for module content types. */
function typeIcons(rawCat) {
  var icons = [];
  if (rawCat.includes('anime')) icons.push('mdi:television-play');
  if (rawCat.includes('movie') || rawCat.includes('show') || rawCat.includes('film')) icons.push('mdi:movie-open-outline');
  if (rawCat === 'mangas' || rawCat.includes('manga')) icons.push('mdi:book-open-page-variant-outline');
  if (rawCat === 'novels' || rawCat.includes('novel')) icons.push('mdi:script-text-outline');
  if (rawCat.includes('torrent') || rawCat.includes('debrid')) icons.push('mdi:magnet');
  if (!icons.length) icons.push('mdi:movie-open-outline');
  return icons;
}

function primaryApp(m) {
  if (!m) return 'sora';
  if (m.supportsSora !== false) return 'sora';
  if (m.supportsLuna !== false) return 'luna';
  if (m.supportsShirox === true) return 'shirox';
  return 'sora';
}

function deepLink(app, manifestUrl) {
  // Preserve the tested Sora scheme; Luna/Shirox mirror it.
  if (app === 'luna') return 'luna://module?url=' + encodeURIComponent(manifestUrl);
  if (app === 'shirox') return 'shirox://module?url=' + encodeURIComponent(manifestUrl);
  return 'sora://module?url=' + encodeURIComponent(manifestUrl);
}

function setGridBusy(on) {
  if (grid) grid.setAttribute('aria-busy', on ? 'true' : 'false');
}

function showState(kind) {
  if (!grid) return;
  if (kind === 'loading') {
    setGridBusy(true);
    grid.innerHTML = '<div class="skeleton" aria-hidden="true"></div>'.repeat(6);
  } else {
    grid.innerHTML = '<div class="state-box"><div class="spinner"></div><div>' + esc(t('state.loading')) + '</div></div>';
  }
}

function showFail() {
  if (!grid) return;
  setGridBusy(false);
  grid.innerHTML = '<div class="state-box">' + esc(t('state.fail')) + '</div>';
  // Keep cufiy cards even if our own index failed to load.
  renderCufiyCards();
}

/* Render shells immediately (fast first paint), then hydrate per manifest. */
function renderShells() {
  if (!grid) return;
  grid.innerHTML = entries.map(function (e, i) {
    var dis = e.discontinued ? ' card-discontinued' : '';
    var updatedChip = e.updated
      ? '<div class="card-updated"><span class="material-symbols-outlined icon-sm" aria-hidden="true">schedule</span><span class="chip chip-updated" data-role="updated"></span></div>'
      : '';
    return '<article class="card' + dis + '" data-id="' + esc(e.id) + '" style="animation-delay:' + Math.min(i, 10) * 30 + 'ms">' +
      '<div class="card-head"><div class="card-icon">' +
      cardIconImg(e, e.name) +
      '</div><div class="cufiy-head-info"><div class="card-title-row">' +
      '<h3 class="card-title"><button type="button" class="card-title-btn" data-detail="' + esc(e.id) + '" title="' + esc(e.name) + '">' + esc(e.name) + '</button></h3><span class="ver" data-role="ver">…</span>' +
      '</div><div class="card-branch"><span class="card-id">' + esc(e.id) + '</span><span class="health-badge" data-role="health"></span></div></div>' +
      (e.discontinued ? '<span class="discontinued-badge"><span class="material-symbols-outlined icon-sm" aria-hidden="true">block</span> Discontinued</span>' : '') +
      (!e.discontinued && e.badge ? '<span class="fresh-badge"><span class="material-symbols-outlined icon-sm" aria-hidden="true">new_releases</span> ' + esc(String(e.badge)) + '</span>' : '') +
      '</div><div class="card-body"><div class="meta" data-role="meta"><span class="chip">loading…</span></div>' + updatedChip + '<div class="links" data-role="links"></div></div></article>';
  }).join('');
  entries.forEach(function (e) {
    var card = grid.querySelector('[data-id="' + cssEsc(e.id) + '"]');
    if (card) cards[e.id] = {
      card: card,
      meta: card.querySelector('[data-role="meta"]'),
      links: card.querySelector('[data-role="links"]'),
      ver: card.querySelector('[data-role="ver"]'),
      updated: card.querySelector('[data-role="updated"]'),
      health: card.querySelector('[data-role="health"]')
    };
  });
  applyStatusBadges();
}

function hydrate(entry, m) {
  manifests[entry.id] = m;
  var ref = cards[entry.id];
  if (!ref) return;
  ref.ver.textContent = formatVersion(m.version) || '?';

  var rawCat = rawCategory(entry);
  var icons = typeIcons(rawCat).map(function (ic) {
    return '<span class="card-types">' + iconSvg(ic) + '</span>';
  }).join('');
  var lang = parseLanguage(m.language);
  var dl = m.downloadSupport ? '<span class="material-symbols-outlined icon-sm cufiy-dl" title="Download supported" role="img" aria-label="Download supported">cloud_download</span>' : '';
  ref.meta.innerHTML = '<div class="cufiy-meta"><span class="cufiy-flag" role="img" aria-label="' + esc(lang.label) + '">' + flagImgs(lang) + '</span>' +
    '<span class="cufiy-lang">' + esc(lang.label) + '</span>' + icons + dl + '</div>';

  ref.links.textContent = '';
  if (entry.discontinued) {
    var bar = el('div', 'discontinued-bar');
    bar.innerHTML = '<span class="material-symbols-outlined icon-sm" aria-hidden="true">block</span> Discontinued';
    ref.links.appendChild(bar);
    return;
  }

  var app = primaryApp(m);
  var target = entry.manifestUrl;
  var badge = function (label, on) {
    return '<span class="' + (on ? 'on' : '') + '">' + esc(label) + '</span>';
  };
  var appsHtml = '<div class="apps">' +
    badge('Sora', m.supportsSora !== false) +
    badge('Luna', m.supportsLuna !== false) +
    badge('Shirox', m.supportsShirox === true) +
    (m.supportsEclipse ? badge('Eclipse', true) : '') + '</div>';

  var wrap = document.createElement('div');
  wrap.innerHTML =
    '<div class="card-bottom"><div class="author">' +
    (m.author && m.author.icon ? '<img src="' + esc(resolveIcon(m.author.icon)) + '" alt="" loading="lazy" decoding="async" onerror="this.remove()">' : '') +
    '<span style="color:var(--fg-muted);font-weight:500" data-role="by">' + esc(t('card.by')) + '</span>' +
    (m.author && m.author.url
      ? '<a href="' + esc(m.author.url) + '" target="_blank" rel="noopener">' + esc(m.author.name || '?') + '</a>'
      : '<span>' + esc((m.author && m.author.name) || '?') + '</span>') +
    '</div>' + appsHtml + '</div>' +
    '<div class="split"><button class="add" type="button" data-copy="' + esc(target) + '">' +
    '<span class="material-symbols-outlined" style="font-size:20px" aria-hidden="true">link</span><span data-role="copylabel">' + esc(t('card.copy')) + '</span></button>' +
    '<button class="save" type="button" data-save="' + esc(entry.id) + '" aria-pressed="' + (saved[entry.id] ? 'true' : 'false') + '" aria-label="' + esc(saved[entry.id] ? t('card.saved') : t('card.save')) + '" title="' + esc(saved[entry.id] ? t('card.saved') : t('card.save')) + '">' +
    '<svg class="ico ico-star-empty" aria-hidden="true"><use href="#ico-mdi-star-outline"></use></svg>' +
    '<svg class="ico ico-star-full" aria-hidden="true"><use href="#ico-mdi-star"></use></svg></button>' +
    '<a class="copy" href="' + esc(deepLink(app, target)) + '" aria-label="' + esc(t('card.add')) + '" title="' + esc(t('card.add')) + '">' +
    '<span class="material-symbols-outlined" style="font-size:20px" aria-hidden="true">add</span></a></div>';
  var bottom = wrap.querySelector('.card-bottom');
  if (bottom) ref.links.appendChild(bottom);
  var split = wrap.querySelector('.split');
  if (split) ref.links.appendChild(split);
  syncSaveButton(ref.links.querySelector('[data-save]'), !!saved[entry.id]);
  if (detailState && detailState.kind === 'module' && detailState.id === entry.id) renderDetail();
}

var TOP_PICKS_IDS = [
  'reanime', 'aniyan', 'allmanga', 'anikoto', 'anidb', 'atsumaru',
  'henaojara', 'mangadex', 'weebcentral', 'kisskh', 'streamcloud',
  'anime-sama', 'aniliberty', 'mangabuddy', 'mangafreak', 'novelfire',
  'allmanga-novels'
];

var LANG_ORDER = [
  'English', 'Spanish', 'French', 'Portuguese', 'Italian',
  'German', 'Russian', 'Chinese', 'Arabic', 'Indonesian',
  'Japanese', 'Korean', 'Thai', 'Multi', 'Other'
];

var LANG_BUCKET_PATTERNS = [
  ['English', /english|\beng\b|\ben\b/],
  ['Spanish', /spanish|español|\bes\b/],
  ['French', /french|français|\bfr\b/],
  ['Portuguese', /portuguese|português|\bpt\b/],
  ['Italian', /italian|italiano|\bit\b/],
  ['German', /german|deutsch|\bde\b/],
  ['Russian', /russian|\bru\b/],
  ['Chinese', /chinese|\bzh\b/],
  ['Arabic', /arabic|\bar\b/],
  ['Indonesian', /indonesian|\bid\b/],
  ['Japanese', /japanese|\bja\b/],
  ['Korean', /korean|\bko\b/],
  ['Thai', /thai|\bth\b/]
];

function languageBuckets(raw) {
  var s = String(raw || '').toLowerCase();
  if (!s || s === 'other') return ['Other'];
  var out = [];
  for (var i = 0; i < LANG_BUCKET_PATTERNS.length; i++) {
    if (LANG_BUCKET_PATTERNS[i][1].test(s)) out.push(LANG_BUCKET_PATTERNS[i][0]);
  }
  if (/\bmulti\b|\ball\b|asian/.test(s) || (!out.length && /sub\/dub/.test(s))) {
    if (out.indexOf('Multi') === -1) out.push('Multi');
  }
  return out.length ? out : ['Other'];
}

function makeCarouselControls(track) {
  var controls = document.createElement('div');
  controls.className = 'carousel-controls';
  var prev = document.createElement('button');
  prev.type = 'button';
  prev.className = 'carousel-btn';
  prev.setAttribute('aria-label', t('carousel.prev'));
  prev.innerHTML = '<span class="material-symbols-outlined icon-sm" aria-hidden="true">chevron_left</span>';
  var next = document.createElement('button');
  next.type = 'button';
  next.className = 'carousel-btn';
  next.setAttribute('aria-label', t('carousel.next'));
  next.innerHTML = '<span class="material-symbols-outlined icon-sm" aria-hidden="true">chevron_right</span>';
  prev.addEventListener('click', function () {
    track.scrollBy({ left: -Math.max(320, track.clientWidth * 0.8), behavior: 'smooth' });
  });
  next.addEventListener('click', function () {
    track.scrollBy({ left: Math.max(320, track.clientWidth * 0.8), behavior: 'smooth' });
  });
  controls.appendChild(prev);
  controls.appendChild(next);
  return controls;
}

function buildTopPickCard(e) {
  var m = manifests[e.id] || {};
  var st = statusState(e.id);
  var badge = statusEntry(e.id)
    ? '<span class="health-badge" data-status="' + esc(st) + '">' + esc(statusLabel(st)) + '</span>'
    : '';
  var card = document.createElement('div');
  card.className = 'top-pick-card';
  card.setAttribute('data-top-pick', e.id);
  card.innerHTML =
    '<button type="button" class="top-pick-main" data-detail="' + esc(e.id) + '">' +
      '<div class="card-icon top-pick-icon">' + cardIconImg(e, e.name) + '</div>' +
      '<div class="top-pick-info">' +
        '<div class="top-pick-title">' + esc(e.name) + '</div>' +
        '<div class="top-pick-meta">' + esc(e.category || m.type || '') + (badge ? ' ' + badge : '') + '</div>' +
      '</div>' +
    '</button>' +
    '<button type="button" class="top-pick-add" data-copy="' + esc(e.manifestUrl) + '" aria-label="' + esc(t('card.copy')) + '" title="' + esc(t('card.copy')) + '">' +
      '<span class="material-symbols-outlined icon-sm" aria-hidden="true">link</span>' +
    '</button>';
  return card;
}

var lastCarouselKey = '';

function renderGrid() {
  if (!grid) return;
  if (!entries.length && !Object.keys(cufiyCards).length) return;
  grid.classList.add('grid-carousels');

  var visible = 0;
  var ordered = entries.slice().sort(sortEntry);

  // Filter visibility: active/working go into language carousels,
  // broken modules go into their own "Needs fixing" carousel before Discontinued.
  var visibleActive = [];
  var visibleBroken = [];
  var visibleDiscontinued = [];
  ordered.forEach(function (e) {
    var ref = cards[e.id];
    if (!ref) return;
    var show = matchCat(e) && matchApp(e) && matchSearch(e) && matchStatus(e) && (!state.savedOnly || !!saved[e.id]);
    ref.card.style.display = show ? '' : 'none';
    if (ref.updated) ref.updated.textContent = t('card.updated', { d: e.updated });
    if (show) {
      visible++;
      if (e.discontinued) visibleDiscontinued.push(e);
      else if (statusState(e.id) === 'broken') visibleBroken.push({ key: 'm:' + e.id, node: ref.card });
      else visibleActive.push(e);
    }
  });

  applyStatusBadges();

  var visibleCufiy = [];
  Object.keys(cufiyCards).sort(function (a, b) { return a.localeCompare(b); }).forEach(function (name) {
    var c = cufiyCards[name];
    var st = cufiyStatusState(name);
    var cshow = !state.savedOnly &&
      (!state.workingOnly || st === 'working') &&
      cufiyMatchCat(c.mod, state.cat) && cufiyMatchSearch(c.mod, state.q);
    c.card.style.display = cshow ? '' : 'none';
    if (cshow) {
      visible++;
      if (st === 'broken') visibleBroken.push({ key: 'c:' + name, node: c.card });
      else visibleCufiy.push({ name: name, ref: c });
    }
  });

  // Group visible active + cufiy cards into every matching language carousel.
  var groups = {};
  function addToGroups(rawLang, key, node) {
    var buckets = languageBuckets(rawLang);
    for (var i = 0; i < buckets.length; i++) {
      var b = buckets[i];
      if (!groups[b]) groups[b] = [];
      groups[b].push({ key: key, node: node });
    }
  }
  visibleActive.forEach(function (e) {
    var m = manifests[e.id] || {};
    addToGroups(m.language || e.language || '', 'm:' + e.id, cards[e.id].card);
  });
  visibleCufiy.forEach(function (item) {
    addToGroups(item.ref.mod.language || '', 'c:' + item.name, item.ref.card);
  });

  // Build Top Picks list (visible non-discontinued, non-broken).
  var entryById = {};
  visibleActive.forEach(function (e) { entryById[e.id] = e; });
  var topPicks = [];
  TOP_PICKS_IDS.forEach(function (id) {
    if (entryById[id]) topPicks.push(entryById[id]);
  });

  var langKeys = Object.keys(groups).sort(function (a, b) {
    var ia = LANG_ORDER.indexOf(a);
    var ib = LANG_ORDER.indexOf(b);
    if (ia === -1) ia = 999;
    if (ib === -1) ib = 999;
    return ia !== ib ? ia - ib : a.localeCompare(b);
  });

  var structKey = [
    lang,
    topPicks.map(function (e) { return e.id; }).join(','),
    langKeys.map(function (lk) { return lk + ':' + groups[lk].map(function (x) { return x.key; }).join(','); }).join(';'),
    visibleBroken.map(function (x) { return x.key; }).join(','),
    visibleDiscontinued.map(function (e) { return e.id; }).join(',')
  ].join('||');

  if (structKey !== lastCarouselKey) {
    var shouldSuppressAnim = lastCarouselKey !== '';
    // Detach existing sections safely without destroying cached card nodes.
    grid.querySelectorAll('.carousel-section').forEach(function (sec) { sec.remove(); });
    var emptyOld = grid.querySelector('.empty');

    function appendSection(title, subtitleHtml, count, nodes, extraClass, iconHtml) {
      var sec = document.createElement('section');
      sec.className = 'carousel-section' + (extraClass ? ' ' + extraClass : '');
      var head = document.createElement('div');
      head.className = 'carousel-head';
      var left = document.createElement('div');
      left.className = 'carousel-head-copy';
      left.innerHTML = '<h3 class="carousel-title">' + (iconHtml || '') + esc(title) +
        ' <span class="carousel-count">' + count + '</span></h3>' +
        (subtitleHtml ? '<p class="carousel-sub">' + subtitleHtml + '</p>' : '');
      var track = document.createElement('div');
      track.className = 'carousel-track';
      head.appendChild(left);
      head.appendChild(makeCarouselControls(track));
      nodes.forEach(function (node) {
        if (shouldSuppressAnim && node.style) node.style.animation = 'none';
        track.appendChild(node);
      });
      sec.appendChild(head);
      sec.appendChild(track);
      if (emptyOld) grid.insertBefore(sec, emptyOld);
      else grid.appendChild(sec);
    }

    if (topPicks.length) {
      appendSection(
        t('carousel.top'),
        esc(t('carousel.topSub')),
        topPicks.length,
        topPicks.map(buildTopPickCard),
        'carousel-featured',
        '<span class="material-symbols-outlined carousel-head-icon is-star" aria-hidden="true">star</span>'
      );
    }

    var usedNodes = new Set();
    langKeys.forEach(function (lk) {
      var list = groups[lk];
      var icon = (lk === 'Multi' || lk === 'Other')
        ? '<span class="material-symbols-outlined carousel-head-icon is-globe" aria-hidden="true">language</span>'
        : '<span class="carousel-flag" aria-hidden="true">' + flagImgs(parseLanguage(lk)) + '</span>';
      var nodes = list.map(function (x) {
        if (!usedNodes.has(x.node)) {
          usedNodes.add(x.node);
          return x.node;
        }
        var clone = x.node.cloneNode(true);
        clone.setAttribute('data-clone', '1');
        return clone;
      });
      appendSection(lk, '', list.length, nodes, '', icon);
    });

    if (visibleBroken.length) {
      appendSection(
        t('carousel.broken'),
        esc(t('carousel.brokenSub')) + '<a class="carousel-sub-link" href="https://github.com/xdfkenny/xdfkenny-Modules/pulls" target="_blank" rel="noopener noreferrer">' + esc(t('carousel.brokenCta')) + '</a>',
        visibleBroken.length,
        visibleBroken.map(function (x) { return x.node; }),
        'is-broken',
        '<span class="material-symbols-outlined carousel-head-icon is-broken" aria-hidden="true">build</span>'
      );
    }

    if (visibleDiscontinued.length) {
      appendSection(
        t('carousel.discontinued'),
        '',
        visibleDiscontinued.length,
        visibleDiscontinued.map(function (e) { return cards[e.id].card; }),
        'is-discontinued',
        '<span class="material-symbols-outlined carousel-head-icon is-muted" aria-hidden="true">block</span>'
      );
    }

    lastCarouselKey = structKey;
  }

  // Refresh labels baked at hydrate time so the lang switch applies to cards.
  grid.querySelectorAll('[data-role="copylabel"]').forEach(function (n) { n.textContent = t('card.copy'); });
  grid.querySelectorAll('[data-role="addlabel"]').forEach(function (n) { n.textContent = t('card.add'); });
  grid.querySelectorAll('[data-role="by"]').forEach(function (n) { n.textContent = t('card.by'); });
  grid.querySelectorAll('[data-role="cufiy-open"]').forEach(function (n) { n.textContent = t('cufiy.open'); });
  grid.querySelectorAll('.split a.copy').forEach(function (b) {
    b.title = t('card.add');
    b.setAttribute('aria-label', t('card.add'));
  });
  grid.querySelectorAll('.split button.copy').forEach(function (b) {
    b.title = t('card.copy');
    b.setAttribute('aria-label', t('card.copy'));
  });
  grid.querySelectorAll('.split .save').forEach(function (b) {
    var label = b.getAttribute('aria-pressed') === 'true' ? t('card.saved') : t('card.save');
    b.title = label;
    b.setAttribute('aria-label', label);
  });
  // Empty state (reference pattern).
  var empty = grid.querySelector('.empty');
  if (!visible) {
    if (!empty) {
      empty = document.createElement('div');
      empty.className = 'empty';
      empty.style.gridColumn = '1/-1';
      grid.appendChild(empty);
    }
    var savedEmpty = state.savedOnly && savedCount() === 0;
    empty.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">' + (savedEmpty ? 'star' : 'search_off') + '</span><h3>' +
      esc(t(savedEmpty ? 'empty.saved.t' : 'empty.t')) + '</h3><p>' +
      esc(t(savedEmpty ? 'empty.saved.d' : 'empty.d')) + '</p>';
    empty.hidden = false;
  } else if (empty) {
    empty.hidden = true;
  }
  updateSavedUi();
  updateResultCount();
  syncCompactFilterTitles();
}

/* ---------------- saved list (localStorage) ---------------- */

var SAVED_KEY = 'xdf.saved.v1';
var saved = (function () {
  try {
    var arr = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]');
    var out = {};
    if (Array.isArray(arr)) arr.forEach(function (id) { if (typeof id === 'string') out[id] = true; });
    return out;
  } catch (e) { return {}; }
})();

function savedCount() { return Object.keys(saved).length; }

function persistSaved() {
  try { localStorage.setItem(SAVED_KEY, JSON.stringify(Object.keys(saved))); } catch (e) { /* ignore */ }
}

function syncSaveButton(btn, on) {
  if (!btn) return;
  btn.classList.toggle('saved', !!on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  var labelText = on ? t('card.saved') : t('card.save');
  btn.title = labelText;
  btn.setAttribute('aria-label', btn.querySelector('[data-save-label]')
    ? (on ? t('detail.saved') : t('detail.save'))
    : labelText);
  var label = btn.querySelector('[data-save-label]');
  if (label) label.textContent = on ? t('detail.saved') : t('detail.save');
}

function updateSavedUi() {
  var n = $('savedCount');
  if (n) n.textContent = String(savedCount());
  var pill = $('savedFilter');
  if (pill) {
    pill.classList.toggle('active', !!state.savedOnly);
    pill.setAttribute('aria-pressed', state.savedOnly ? 'true' : 'false');
  }
  if (grid) grid.querySelectorAll('[data-save]').forEach(function (b) { syncSaveButton(b, !!saved[b.dataset.save]); });
  var modalSave = document.querySelector('#detailActions [data-save]');
  if (modalSave) syncSaveButton(modalSave, !!saved[modalSave.dataset.save]);
}

function toggleSaved(id) {
  if (!id) return;
  if (saved[id]) { delete saved[id]; toast(t('toast.unsaved')); }
  else { saved[id] = true; toast(t('toast.saved')); }
  persistSaved();
  updateSavedUi();
  if (state.savedOnly) renderGrid();
}

/* ---------------- module detail sheet ---------------- */

var detailModal = $('detailModal');
var detailState = null; // { kind: 'module'|'cufiy', id, opener }
var pageRegions = null;

function isDonateModalOpen() {
  var m = $('donateModal');
  return !!(m && m.style.display !== 'none');
}

function syncPageInert() {
  var on = !!(detailModal && !detailModal.hidden) || isDonateModalOpen();
  if (!pageRegions) {
    pageRegions = [document.querySelector('.nav'), $('main'), document.querySelector('.footer')].filter(Boolean);
  }
  pageRegions.forEach(function (node) {
    if (on) {
      node.setAttribute('inert', '');
      node.setAttribute('aria-hidden', 'true');
    } else {
      node.removeAttribute('inert');
      node.removeAttribute('aria-hidden');
    }
  });
}

function focusableIn(root) {
  if (!root) return [];
  return Array.prototype.slice.call(root.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )).filter(function (node) {
    return !node.hasAttribute('hidden') && (node.offsetParent !== null || node.getClientRects().length > 0);
  });
}

function trapTabKey(root, ev) {
  if (!root || ev.key !== 'Tab') return;
  var focusables = focusableIn(root);
  if (!focusables.length) { ev.preventDefault(); return; }
  var first = focusables[0], last = focusables[focusables.length - 1], active = document.activeElement;
  if (!root.contains(active)) {
    ev.preventDefault();
    (ev.shiftKey ? last : first).focus();
  } else if (ev.shiftKey && active === first) {
    ev.preventDefault();
    last.focus();
  } else if (!ev.shiftKey && active === last) {
    ev.preventDefault();
    first.focus();
  }
}

function detailFromHash() {
  var h = location.hash || '';
  var m = h.match(/[?&]module=([^&#]+)/);
  if (m) { try { return { kind: 'module', id: decodeURIComponent(m[1]) }; } catch (e) { /* ignore */ } }
  var c = h.match(/[?&]cufiy=([^&#]+)/);
  if (c) { try { return { kind: 'cufiy', id: decodeURIComponent(c[1]) }; } catch (e) { /* ignore */ } }
  return null;
}

function detailShareUrl(kind, id) {
  return location.href.split('#')[0] + '#/library' + (kind === 'cufiy' ? '?cufiy=' : '?module=') + encodeURIComponent(id);
}

function appBadges(m) {
  function badge(label, on) { return '<span class="' + (on ? 'on' : '') + '">' + esc(label) + '</span>'; }
  return '<div class="apps">' +
    badge('Sora', m.supportsSora !== false) +
    badge('Luna', m.supportsLuna !== false) +
    badge('Shirox', m.supportsShirox === true) +
    (m.supportsEclipse ? badge('Eclipse', true) : '') + '</div>';
}

function openDetail(id, opts) {
  if (!detailModal || !id) return;
  var entry = entries.filter(function (e) { return e.id === id; })[0];
  if (!entry) return;
  var opener = (detailState && detailState.kind === 'module') ? detailState.opener : document.activeElement;
  detailState = { kind: 'module', id: id, opener: opener };
  if (!(opts && opts.fromHash)) {
    try { history.replaceState(null, '', '#/library?module=' + encodeURIComponent(id)); } catch (e) { /* ignore */ }
  }
  openDetailSheet();
}

function openCufiyDetail(name, opts) {
  if (!detailModal || !name) return;
  var mod = cufiyMods.filter(function (m) { return m.name === name; })[0];
  if (!mod) return;
  var opener = (detailState && detailState.kind === 'cufiy') ? detailState.opener : document.activeElement;
  detailState = { kind: 'cufiy', id: name, opener: opener };
  if (!(opts && opts.fromHash)) {
    try { history.replaceState(null, '', '#/library?cufiy=' + encodeURIComponent(name)); } catch (e) { /* ignore */ }
  }
  openDetailSheet();
}

function openDetailSheet() {
  detailModal.hidden = false;
  document.body.classList.add('modal-open');
  renderDetail();
  syncPageInert();
  syncDocumentTitle();
  var closer = $('detailClose');
  if (closer && closer.focus) closer.focus();
}

function closeDetail(opts) {
  if (!detailModal || detailModal.hidden) { detailState = null; return; }
  detailModal.hidden = true;
  document.body.classList.remove('modal-open');
  syncPageInert();
  var opener = detailState && detailState.opener;
  detailState = null;
  syncDocumentTitle();
  if (!(opts && opts.fromHash) && isLibraryRoute()) {
    try { history.replaceState(null, '', '#/library'); } catch (e) { /* ignore */ }
  }
  if (opener && opener.focus && document.contains(opener)) { try { opener.focus(); } catch (e) { /* ignore */ } }
}

function syncDetailRoute() {
  var want = detailFromHash();
  if (want) {
    var same = detailState && detailState.kind === want.kind && detailState.id === want.id;
    if (!same) {
      if (want.kind === 'cufiy') openCufiyDetail(want.id, { fromHash: true });
      else openDetail(want.id, { fromHash: true });
    }
  } else if (detailState) {
    closeDetail({ fromHash: true });
  }
}

function renderDetail() {
  if (!detailState) return;
  if (detailState.kind === 'cufiy') return renderCufiyDetail();
  var id = detailState.id;
  var entry = entries.filter(function (e) { return e.id === id; })[0];
  if (!entry) return;
  var m = manifests[id] || null;

  var iconHost = $('detailIcon');
  if (iconHost) iconHost.innerHTML = cardIconImg(entry, entry.name);

  var branch = $('detailBranch'); if (branch) branch.textContent = entry.id;
  var title = $('detailTitle'); if (title) title.textContent = entry.name;

  var verRow = $('detailVerRow');
  var healthRec = entry.discontinued ? null : statusEntry(entry.id);
  if (verRow) {
    var tags = [];
    if (m && formatVersion(m.version)) tags.push('<span class="ver">' + esc(formatVersion(m.version)) + '</span>');
    if (entry.discontinued) tags.push('<span class="discontinued-badge detail-static-badge"><span class="material-symbols-outlined icon-sm" aria-hidden="true">block</span> ' + esc(t('detail.discontinued')) + '</span>');
    else if (entry.badge) tags.push('<span class="fresh-badge detail-static-badge"><span class="material-symbols-outlined icon-sm" aria-hidden="true">new_releases</span> ' + esc(String(entry.badge)) + '</span>');
    if (healthRec) tags.push('<span class="health-badge detail-static-badge" data-status="' + esc(statusState(entry.id)) + '">' + esc(statusLabel(statusState(entry.id))) + '</span>');
    if (entry.updated) tags.push('<span class="chip"><span class="material-symbols-outlined icon-sm" aria-hidden="true">schedule</span> ' + esc(t('card.updated', { d: entry.updated })) + '</span>');
    verRow.innerHTML = tags.join('');
  }

  var desc = $('detailDesc');
  if (desc) desc.textContent = !m ? t('state.loading') : (m.description ? String(m.description) : t('detail.desc'));

  var meta = $('detailMeta');
  if (meta) {
    if (!m) {
      meta.innerHTML = '';
      meta.style.display = 'none';
    } else {
      meta.style.display = '';
      var lang = parseLanguage(m.language);
      var icons = typeIcons(rawCategory(entry)).map(function (ic) { return '<span class="card-types">' + iconSvg(ic) + '</span>'; }).join('');
      meta.innerHTML = '<div class="cufiy-meta"><span class="cufiy-flag" role="img" aria-label="' + esc(lang.label) + '">' + flagImgs(lang) + '</span>' +
        '<span class="cufiy-lang">' + esc(lang.label) + '</span>' + icons + '</div>';
    }
  }

  var facts = $('detailFacts');
  if (facts) {
    var rows = [];
    function row(label, value) { if (value) rows.push('<div class="fact"><dt>' + esc(label) + '</dt><dd>' + value + '</dd></div>'); }
    row(t('detail.category'), esc(rawCategory(entry) || '—'));
    if (healthRec) {
      var checkedText = formatChecked(healthRec.lastChecked);
      row(t('detail.health'), '<span class="health-badge" data-status="' + esc(statusState(entry.id)) + '">' + esc(statusLabel(statusState(entry.id))) + '</span>' +
        (checkedText ? ' <span class="detail-checked">' + esc(t('status.checked', { d: checkedText })) + '</span>' : ''));
    }
    if (m) {
      if (m.streamType) row(t('detail.stream'), esc(m.streamType));
      if (m.quality) row(t('detail.quality'), esc(m.quality));
      if (m.author && m.author.name) row(t('detail.author'), esc(m.author.name));
    }
    if (entry.sampleQuery) row(t('detail.sample'), '<code>' + esc(entry.sampleQuery) + '</code>');
    row(t('detail.manifest'), '<a href="' + esc(entry.manifestUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(entry.manifestUrl) + '</a>');
    if (m && m.scriptUrl) row(t('detail.script'), '<a href="' + esc(m.scriptUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(t('detail.viewScript')) + ' ↗</a>');
    if (m) row(t('detail.apps'), appBadges(m));
    facts.innerHTML = rows.join('');
  }

  var saveTop = $('detailSaveTop');
  if (saveTop) {
    if (entry.discontinued) {
      saveTop.hidden = true;
      saveTop.removeAttribute('data-save');
    } else {
      saveTop.hidden = false;
      saveTop.setAttribute('data-save', entry.id);
      syncSaveButton(saveTop, !!saved[entry.id]);
    }
  }

  var actions = $('detailActions');
  if (actions) {
    var html = '';
    if (!m) {
      html += '<span class="detail-loading"><span class="spinner spinner-sm"></span>' + esc(t('state.loading')) + '</span>';
    } else {
      html += '<button type="button" class="detail-primary" data-copy="' + esc(entry.manifestUrl) + '"><span class="material-symbols-outlined" aria-hidden="true">link</span>' + esc(t('detail.copy')) + '</button>';
      if (entry.discontinued) {
        html += '<span class="detail-btn is-disabled"><span class="material-symbols-outlined icon-sm" aria-hidden="true">block</span>' + esc(t('detail.discontinued')) + '</span>';
      } else {
        var app = primaryApp(m);
        html += '<a class="detail-btn" href="' + esc(deepLink(app, entry.manifestUrl)) + '">' +
          '<span class="material-symbols-outlined icon-sm" aria-hidden="true">add</span>' + esc(t('detail.install')) + '</a>';
      }
      html += '<button type="button" class="detail-btn" data-copy="' + esc(detailShareUrl('module', entry.id)) + '" data-copy-toast="toast.linkCopied"><span class="material-symbols-outlined icon-sm" aria-hidden="true">share</span>' + esc(t('detail.share')) + '</button>';
    }
    actions.innerHTML = html;
  }
}

function renderCufiyDetail() {
  var saveTop = $('detailSaveTop');
  if (saveTop) {
    saveTop.hidden = true;
    saveTop.removeAttribute('data-save');
  }
  var name = detailState.id;
  var c = cufiyMods.filter(function (m) { return m.name === name; })[0];
  if (!c) return;

  var iconHost = $('detailIcon');
  if (iconHost) {
    var letter = String(c.name || '?').trim().charAt(0).toUpperCase();
    var ic = '<span class="card-icon-fallback" aria-hidden="true">' + esc(letter) + '</span>';
    if (c.iconUrl) ic += '<img src="' + esc(resolveIcon(c.iconUrl)) + '" alt="" loading="lazy" decoding="async" onerror="this.remove()">';
    iconHost.innerHTML = ic;
  }
  var branch = $('detailBranch'); if (branch) branch.textContent = 'original library · verified';
  var title = $('detailTitle'); if (title) title.textContent = c.name;

  var verRow = $('detailVerRow');
  var healthRec = cufiyStatusEntry(c.name);
  if (verRow) {
    var tags = [];
    if (formatVersion(c.version)) tags.push('<span class="ver">' + esc(formatVersion(c.version)) + '</span>');
    if (healthRec) tags.push('<span class="health-badge detail-static-badge" data-status="' + esc(cufiyStatusState(c.name)) + '">' + esc(statusLabel(cufiyStatusState(c.name))) + '</span>');
    if (c.quality && c.quality !== 'N/A') tags.push('<span class="chip">' + esc(c.quality) + '</span>');
    if (c.status) tags.push('<span class="chip">' + esc(c.status) + '</span>');
    verRow.innerHTML = tags.join('');
  }

  var desc = $('detailDesc');
  if (desc) desc.textContent = c.note ? t('detail.cufiyDesc') + ' — ' + c.note : t('detail.cufiyDesc');

  var meta = $('detailMeta');
  if (meta) {
    meta.style.display = '';
    var lang = parseLanguage(c.language || '');
    var icons = typeIcons(String(c.type || '')).map(function (ic) { return '<span class="card-types">' + iconSvg(ic) + '</span>'; }).join('');
    meta.innerHTML = '<div class="cufiy-meta"><span class="cufiy-flag" role="img" aria-label="' + esc(lang.label) + '">' + flagImgs(lang) + '</span>' +
      '<span class="cufiy-lang">' + esc(lang.label) + '</span>' + icons + '</div>';
  }

  var facts = $('detailFacts');
  if (facts) {
    var rows = [];
    function row(label, value) { if (value) rows.push('<div class="fact"><dt>' + esc(label) + '</dt><dd>' + value + '</dd></div>'); }
    row(t('detail.type'), esc(c.type || '—'));
    if (c.quality) row(t('detail.quality'), esc(c.quality));
    row(t('detail.author'), c.author ? (c.authorUrl
      ? '<a href="' + esc(c.authorUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(c.author) + '</a>'
      : esc(c.author)) : '');
    if (healthRec) {
      var hLabel = statusLabel(cufiyStatusState(c.name));
      var hChecked = formatChecked(healthRec.lastChecked);
      row(t('detail.health'), '<span class="health-badge detail-static-badge" data-status="' + esc(cufiyStatusState(c.name)) + '">' + esc(hLabel) + '</span>' + (hChecked ? ' <span class="ver">' + esc(t('status.checked', { d: hChecked })) + '</span>' : ''));
    }
    if (c.tested) {
      var bits = [];
      if (c.tested.evidence) bits.push(String(c.tested.evidence));
      if (c.tested.ms) bits.push((Number(c.tested.ms) / 1000).toFixed(1) + 's');
      if (c.tested.keyword) bits.push('“' + c.tested.keyword + '”');
      row(t('detail.tested'), '<span class="ver">' + esc(bits.join(' · ')) + '</span>');
    }
    row(t('detail.origin'), esc(t('detail.cufiyOrigin')));
    if (c.redirect) row(t('detail.link'), '<a href="' + esc(c.redirect) + '" target="_blank" rel="noopener noreferrer">' + esc(c.redirect) + '</a>');
    facts.innerHTML = rows.join('');
  }

  var actions = $('detailActions');
  if (actions) {
    var html = '';
    if (c.redirect) {
      html += '<a class="detail-primary" href="' + esc(c.redirect) + '" target="_blank" rel="noopener noreferrer">' +
        '<span class="material-symbols-outlined" aria-hidden="true">open_in_new</span>' + esc(t('cufiy.open')) + '</a>';
    }
    html += '<button type="button" class="detail-btn" data-copy="' + esc(detailShareUrl('cufiy', c.name)) + '" data-copy-toast="toast.linkCopied"><span class="material-symbols-outlined icon-sm" aria-hidden="true">share</span>' + esc(t('detail.share')) + '</button>';
    actions.innerHTML = html;
  }
}

function initDetailModal() {
  if (!detailModal || detailModal.dataset.bound) return;
  detailModal.dataset.bound = '1';
  detailModal.addEventListener('click', function (ev) {
    if (ev.target.closest('[data-detail-close]')) { closeDetail(); return; }
    var saveBtn = ev.target.closest('[data-save]');
    if (saveBtn) { toggleSaved(saveBtn.dataset.save); return; }
    var copyBtn = ev.target.closest('[data-copy]');
    if (copyBtn) handleCopy(copyBtn);
  });
  document.addEventListener('keydown', function (ev) {
    if (!detailModal || detailModal.hidden) return;
    if (ev.key === 'Escape') { ev.preventDefault(); closeDetail(); return; }
    if (ev.key === 'Tab') trapTabKey(detailModal.querySelector('.detail-sheet'), ev);
  });
}

function handleCopy(b) {
  if (!b) return;
  copyText(b.dataset.copy).then(function () {
    b.classList.add('copied');
    var ic = b.querySelector('.material-symbols-outlined');
    var orig = ic ? ic.textContent : '';
    if (ic) ic.textContent = 'check';
    toast(t(b.dataset.copyToast || 'toast.copied'));
    setTimeout(function () {
      b.classList.remove('copied');
      if (ic) ic.textContent = orig || 'link';
    }, 1500);
  }).catch(function () { toast(t('toast.copyFail')); });
}

/* copy + toast (delegated, one listener) */

var toastTimer = 0;
function toast(msg) {
  var box = $('toast'), txt = $('toastText');
  if (!box || !txt) return;
  txt.textContent = msg;
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { box.classList.remove('show'); }, 1800);
}

function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  return new Promise(function (resolve, reject) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); resolve(); } catch (e) { reject(e); }
    ta.remove();
  });
}

/* ---------------- library boot ---------------- */

function initControls() {
  var search = $('libSearch'), clear = $('libSearchClear');
  if (search && !search.dataset.bound) {
    search.dataset.bound = '1';
    search.addEventListener('input', debounce(function () {
      state.q = String(search.value || '').trim().toLowerCase();
      if (clear) clear.hidden = !state.q;
      renderGrid();
    }, 150));
  }
  if (clear && !clear.dataset.bound) {
    clear.dataset.bound = '1';
    clear.addEventListener('click', function () {
      if (search) search.value = '';
      state.q = '';
      clear.hidden = true;
      renderGrid();
      if (search) search.focus();
    });
  }
  var cats = $('categoryFilters');
  if (cats && !cats.dataset.bound) {
    cats.dataset.bound = '1';
    cats.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-category]');
      if (!b) return;
      cats.querySelectorAll('.filter-pill').forEach(function (x) {
        x.classList.remove('active');
        x.setAttribute('aria-pressed', 'false');
      });
      b.classList.add('active');
      b.setAttribute('aria-pressed', 'true');
      state.cat = b.dataset.category || 'all';
      renderGrid();
    });
  }
  var apps = $('appFilters');
  if (apps && !apps.dataset.bound) {
    apps.dataset.bound = '1';
    apps.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-app]');
      if (!b) return;
      var id = b.dataset.app;
      state.apps[id] = !state.apps[id];
      b.classList.toggle('active', !!state.apps[id]);
      b.setAttribute('aria-pressed', state.apps[id] ? 'true' : 'false');
      renderGrid();
    });
  }
  if (grid && !grid.dataset.bound) {
    grid.dataset.bound = '1';
    grid.addEventListener('click', function (ev) {
      var saveBtn = ev.target.closest('[data-save]');
      if (saveBtn) { toggleSaved(saveBtn.dataset.save); return; }
      var detailBtn = ev.target.closest('[data-detail]');
      if (detailBtn) { openDetail(detailBtn.dataset.detail); return; }
      var cufiyBtn = ev.target.closest('[data-detail-cufiy]');
      if (cufiyBtn) { openCufiyDetail(cufiyBtn.dataset.detailCufiy); return; }
      var b = ev.target.closest('[data-copy]');
      if (b) handleCopy(b);
    });
  }
  var sortRow = $('sortFilters');
  if (sortRow && !sortRow.dataset.bound) {
    sortRow.dataset.bound = '1';
    sortRow.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-sort]');
      if (!b) return;
      var next = state.sort === b.dataset.sort ? '' : b.dataset.sort;
      state.sort = next;
      sortRow.querySelectorAll('.filter-pill-sort').forEach(function (x) {
        var on = x.dataset.sort === state.sort;
        x.classList.toggle('active', on);
        x.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      renderGrid();
    });
  }
  var randomPick = $('randomPick');
  if (randomPick && !randomPick.dataset.bound) {
    randomPick.dataset.bound = '1';
    randomPick.addEventListener('click', function () {
      var pool = filtered().filter(function (e) { return !e.discontinued; });
      if (!pool.length) { toast(t('empty.t')); return; }
      openDetail(pool[Math.floor(Math.random() * pool.length)].id);
    });
  }
  var savedPill = $('savedFilter');
  if (savedPill && !savedPill.dataset.bound) {
    savedPill.dataset.bound = '1';
    savedPill.addEventListener('click', function () {
      state.savedOnly = !state.savedOnly;
      updateSavedUi();
      renderGrid();
    });
  }
  var workingPill = $('workingFilter');
  if (workingPill && !workingPill.dataset.bound) {
    workingPill.dataset.bound = '1';
    workingPill.addEventListener('click', function () {
      state.workingOnly = !state.workingOnly;
      workingPill.classList.toggle('active', state.workingOnly);
      workingPill.setAttribute('aria-pressed', state.workingOnly ? 'true' : 'false');
      renderGrid();
    });
  }
  if (!initControls.keysBound) {
    initControls.keysBound = true;
    document.addEventListener('keydown', function (ev) {
      if (ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      var tg = ev.target || {};
      var typing = tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || tg.isContentEditable;
      if (typing || !isLibraryRoute()) return;
      if (ev.key === '/' && detailModal && detailModal.hidden) {
        ev.preventDefault();
        var s = $('libSearch');
        if (s) s.focus();
      }
    });
  }
  updateSavedUi();
  enableChipDrag($('categoryFilters'));
}

function enableChipDrag(node) {
  if (!node || node.dataset.drag) return;
  node.dataset.drag = '1';
  var down = false, sx = 0, sl = 0, moved = false;
  node.addEventListener('pointerdown', function (e) {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    down = true; moved = false; sx = e.clientX; sl = node.scrollLeft;
    node.classList.add('dragging');
  });
  window.addEventListener('pointermove', function (e) {
    if (!down) return;
    var dx = e.clientX - sx;
    if (Math.abs(dx) > 4) moved = true;
    node.scrollLeft = sl - dx;
  });
  window.addEventListener('pointerup', function () {
    down = false;
    node.classList.remove('dragging');
    setTimeout(function () { moved = false; }, 0);
  });
  node.addEventListener('click', function (e) {
    if (moved) { e.stopPropagation(); e.preventDefault(); }
  }, true);
}

function bootLibrary() {
  initControls();
  if (booted || loading) { renderGrid(); return; }
  loading = true;
  showState('loading');
  loadIndex().then(function (mods) {
    entries = mods;
    renderShells();
    renderCufiyCards();
    renderGrid();
    setGridBusy(false);
    updateStats();
    syncDetailRoute();
    // 1) Hydrate instantly from the bundled metadata snapshot (+ cache) so the
    //    grid is complete even when raw.githubusercontent is slow/unreachable.
    return loadLocalMeta().then(function (idx) {
      entries.forEach(function (entry) {
        var hit = cacheRead(entry.id) || (idx && idx[entry.id]);
        if (hit) hydrate(entry, hit);
      });
      renderGrid();
      updateStats();
      syncDetailRoute();
      // 2) Refresh live manifests in the background with a short timeout;
      //    failures simply keep the snapshot values already on screen.
      return mapLimit(entries, CONCURRENCY, function (entry) {
        return fetchJson(entry.manifestUrl, 3000).then(function (m) {
          cacheWrite(entry.id, m);
          if (!manifests[entry.id] || manifestSig(manifests[entry.id]) !== manifestSig(m)) {
            hydrate(entry, m);
          }
        }).catch(function () {
          if (!manifests[entry.id]) {
            var ref = cards[entry.id];
            if (ref) {
              ref.ver.textContent = '?';
              ref.meta.innerHTML = '<span class="chip">offline</span>';
            }
          }
        }).then(function () { renderGrid(); });
      });
    });
  }).then(function () {
    booted = true;
    loading = false;
    renderGrid();
    updateStats();
    syncDetailRoute();
  }).catch(function () {
    loading = false;
    showFail();
  });
}

/* Preload index on landing too so stats + first library paint are instant. */
function preloadForLanding() {
  if (booted || loading || isLibraryRoute()) return;
  loading = true;
  loadIndex().then(function (mods) {
    entries = mods;
    loading = false;
    // Hydrate stats from the bundled metadata snapshot first, then refresh live.
    return loadLocalMeta().then(function (idx) {
      if (idx) {
        mods.forEach(function (e) {
          var hit = cacheRead(e.id) || idx[e.id];
          if (hit) manifests[e.id] = hit;
        });
      }
      updateStats();
      return allSettled(mods.map(preloadOne)).then(function () { updateStats(); });
    });
  }).catch(function () { loading = false; });
}

function preloadOne(entry) {
  var hit = cacheRead(entry.id);
  if (hit) { manifests[entry.id] = hit; return Promise.resolve(hit); }
  return fetchJson(entry.manifestUrl, 3000).then(function (m) {
    manifests[entry.id] = m;
    cacheWrite(entry.id, m);
    return m;
  }).catch(function () { return manifests[entry.id] || null; });
}

/* ---------------- cufiy modules (verified external sources as cards) -------
 *
 * cufiy-bridge.json lists modules from the original cufiy library that the
 * test harness verified as working (live search → content pipeline). They are
 * not bundled with this Sora package and are NOT in modules.json. They are
 * rendered INTO the main library grid as regular cards with a "Cufiy" badge;
 * the card action opens cufiy's library pre-filtered to that module:
 * /library/?q=<sourceName>. They participate in the standard search /
 * category / sort filters like any other card. */

var cufiyMods = [];   // cufiy-bridge.json rows
var cufiyCards = {};  // name -> {card, mod}

/* Category chips (mirror matchCat semantics against the cufiy type string). */
function cufiyMatchCat(m, cat) {
  if (cat === 'all') return true;
  var s = String(m.type || '').toLowerCase();
  if (cat === 'anime') return s.indexOf('anime') !== -1;
  if (cat === 'movie') return s.indexOf('movie') !== -1 || s.indexOf('show') !== -1 || s.indexOf('film') !== -1;
  if (cat === 'manga') return s.indexOf('manga') !== -1;
  if (cat === 'novel') return s.indexOf('novel') !== -1;
  if (cat === 'torrent') return s.indexOf('torrent') !== -1 || s.indexOf('debrid') !== -1;
  return true;
}

function cufiyMatchSearch(m, q) {
  if (!q) return true;
  var hay = [m.name, m.type, m.language, m.quality, m.author].filter(Boolean).join(' ').toLowerCase();
  return hay.indexOf(q) !== -1;
}

function cufiyCardHtml(m, i) {
  var lang = parseLanguage(m.language || '');
  var icons = typeIcons(String(m.type || '')).map(function (ic) {
    return '<span class="card-types">' + iconSvg(ic) + '</span>';
  }).join('');
  var quality = (m.quality && m.quality !== 'N/A') ? '<span class="chip">' + esc(m.quality) + '</span>' : '';
  var iconImg = m.iconUrl
    ? '<span class="card-icon-fallback" aria-hidden="true">' + esc((m.name || '?').trim().charAt(0).toUpperCase()) + '</span>' +
      '<img src="' + esc(resolveIcon(m.iconUrl)) + '" alt="" loading="lazy" decoding="async" onerror="this.remove()">'
    : '<span class="card-icon-fallback" aria-hidden="true">' + esc((m.name || '?').trim().charAt(0).toUpperCase()) + '</span>';
  var authorImg = m.authorIcon ? '<img src="' + esc(resolveIcon(m.authorIcon)) + '" alt="" loading="lazy" decoding="async" onerror="this.remove()">' : '';
  var authorName = m.author
    ? (m.authorUrl
      ? '<a href="' + esc(m.authorUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(m.author) + '</a>'
      : '<span>' + esc(m.author) + '</span>')
    : '';
  return '<article class="card card-cufiy" data-cufiy="' + esc(m.name) + '" style="animation-delay:' + Math.min(i, 10) * 30 + 'ms">' +
    '<div class="card-head"><div class="card-icon">' + iconImg + '</div>' +
    '<div class="cufiy-head-info"><div class="card-title-row">' +
    '<h3 class="card-title"><button type="button" class="card-title-btn" data-detail-cufiy="' + esc(m.name) + '" title="' + esc(m.name) + '">' + esc(m.name) + '</button></h3>' +
    (formatVersion(m.version) ? '<span class="ver">' + esc(formatVersion(m.version)) + '</span>' : '') +
    '</div><div class="card-branch"><span>original library</span><span class="health-badge" data-role="health"></span></div></div>' +
    '<span class="cufiy-card-badge" title="Verified module from the original cufiy library"><span class="material-symbols-outlined icon-sm" aria-hidden="true">public</span> ' + esc(t('cufiy.badge')) + '</span>' +
    '</div>' +
    '<div class="card-body"><div class="meta"><span class="cufiy-flag" role="img" aria-label="' + esc(lang.label) + '">' + flagImgs(lang) + '</span>' +
    '<span class="cufiy-lang">' + esc(lang.label) + '</span>' + icons + quality + '</div>' +
    '<div class="links">' +
    '<div class="card-bottom"><div class="author">' + authorImg +
    '<span style="color:var(--fg-muted);font-weight:500" data-role="by">' + esc(t('card.by')) + '</span>' +
    authorName + '</div></div>' +
    '<div class="split"><a class="add" href="' + esc(m.redirect) + '" target="_blank" rel="noopener noreferrer">' +
    '<span class="material-symbols-outlined" style="font-size:20px" aria-hidden="true">open_in_new</span>' +
    '<span data-role="cufiy-open">' + esc(t('cufiy.open')) + '</span></a></div>' +
    '</div></div></article>';
}

/* Idempotent: rebuilds all cufiy cards at the end of the main grid. */
function renderCufiyCards() {
  if (!grid) return;
  grid.querySelectorAll('.card-cufiy').forEach(function (el) { el.remove(); });
  cufiyCards = {};
  cufiyMods.forEach(function (m, i) {
    var wrap = document.createElement('div');
    wrap.innerHTML = cufiyCardHtml(m, i);
    var el = wrap.firstElementChild;
    grid.appendChild(el);
    cufiyCards[m.name] = { card: el, mod: m, health: el.querySelector('[data-role="health"]') };
  });
}

function loadCufiyBridge() {
  fetchJson('cufiy-bridge.json').catch(function () {
    return fetchJson(RAW_REPO + '/main/cufiy-bridge.json');
  }).then(function (data) {
    if (!data || !Array.isArray(data.modules)) return;
    cufiyMods = data.modules;
    renderCufiyCards();
    renderGrid();
    updateResultCount();
    syncDetailRoute();
  }).catch(function () { /* cufiy list unavailable — our own library is unaffected */ });
}

/* ---------------- init ---------------- */

var LIBRARY_FALLBACK = 'https://modules.xdfke.me/modules/?embed=true';

/* Dynamic library URL (reference optimization): same-origin when served over
 * HTTP, frozen fallback for file:// previews. Keeps our tested
 * sora://default_page?url= scheme. */
function libraryPageUrl() {
  try {
    if (location.origin && location.origin.indexOf('http') === 0) {
      return new URL('modules/?embed=true', location.href).href;
    }
  } catch (e) { /* ignore */ }
  return LIBRARY_FALLBACK;
}

function initHeroBtn() {
  var b = $('btnHeroAddSora');
  if (b) b.href = 'sora://default_page?url=' + encodeURIComponent(libraryPageUrl());
}

/* Donation modal — only on mobile, only on landing page */
function initDonateModal() {
  var modal = $('donateModal');
  if (!modal) return;
  var closeBtn = $('donateClose');
  var backdrop = $('donateBackdrop');
  function isMobile() { return window.matchMedia('(max-width: 768px)').matches; }
  var DONATE_SEEN = 'xdf.donateSeen';
  var DONATE_EVERY = 14 * 24 * 60 * 60 * 1000;
  function shouldShow() {
    try {
      var t = parseInt(localStorage.getItem(DONATE_SEEN) || '0', 10);
      return !t || (Date.now() - t) > DONATE_EVERY;
    } catch (e) { return true; }
  }
  function markSeen() {
    try { localStorage.setItem(DONATE_SEEN, String(Date.now())); } catch (e) { /* ignore */ }
  }
  var lastFocus = null;
  function dismiss() {
    modal.style.display = 'none';
    document.body.style.overflow = '';
    syncPageInert();
    if (lastFocus && lastFocus.focus) { lastFocus.focus(); lastFocus = null; }
  }
  function show() {
    // only show on landing page, not library (avoids accidental clicks on library links)
    if (!isMobile() || isLibraryRoute() || !shouldShow()) return;
    markSeen();
    lastFocus = document.activeElement;
    modal.style.display = '';
    document.body.style.overflow = 'hidden';
    syncPageInert();
    if (closeBtn) closeBtn.focus();
  }
  function onDismiss(e) {
    // only dismiss when tapping the backdrop or modal itself, NOT the box content
    if (e.target === modal || e.target === backdrop) dismiss();
  }
  if (closeBtn) closeBtn.addEventListener('click', dismiss);
  if (closeBtn) closeBtn.addEventListener('touchend', dismiss);
  if (backdrop) backdrop.addEventListener('click', onDismiss);
  if (backdrop) backdrop.addEventListener('touchend', onDismiss);
  document.addEventListener('keydown', function (e) {
    if (modal.style.display === 'none') return;
    if (e.key === 'Escape') { e.preventDefault(); dismiss(); return; }
    if (e.key === 'Tab') trapTabKey(modal.querySelector('.donate-modal-box'), e);
  });
  if (window.matchMedia) {
    var mq = window.matchMedia('(max-width: 768px)');
    mq.addEventListener('change', function (e) {
      if (e.matches) show();
      else { modal.style.display = 'none'; document.body.style.overflow = ''; syncPageInert(); }
    });
  }
  /* Let people see the hero first; never interrupt someone already reading. */
  var donateTried = false;
  setTimeout(function () {
    if (donateTried) return;
    donateTried = true;
    if (window.scrollY > 260 || isLibraryRoute()) return;
    show();
  }, 9000);
}

initTheme();
initNav();
initSkipLink();
initCardSpotlight();
initHeroBtn();
makeSnow();
applyI18n();
initDetailModal();
route();
initDonateModal();
preloadForLanding();
loadCufiyBridge();
loadModuleStatus();
