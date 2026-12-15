// Сторінки фільмів і серіалів іншими мовами: /en/movie/..., /pl/movie/... тощо.
// Назви й описи — з TMDB відповідною мовою; після відкриття завантажується сам сайт тією ж мовою.
// Зв'язок між мовними версіями — через hreflang у sitemap.xml і в HTML.
const fs = require('fs');
const path = require('path');

const SITE_URL = 'https://kinobaza.site';
const IMG = 'https://image.tmdb.org/t/p/';

const LANGS = {
    en: { tmdb: 'en-US', name: 'English', watch: 'Watch online', site: 'KinoBaza — watch movies and TV shows online', siteDesc: 'Watch movies and TV shows online: new releases, top rated films, trailers and recommendations.', movie: 'movie', tv: 'TV series', similar: 'More', home: 'Home' },
    pl: { tmdb: 'pl-PL', name: 'Polski', watch: 'Oglądaj online', site: 'KinoBaza — filmy i seriale online', siteDesc: 'Oglądaj filmy i seriale online: nowości, najlepiej oceniane filmy, zwiastuny i rekomendacje.', movie: 'film', tv: 'serial', similar: 'Więcej', home: 'Strona główna' },
    de: { tmdb: 'de-DE', name: 'Deutsch', watch: 'Online ansehen', site: 'KinoBaza — Filme und Serien online', siteDesc: 'Filme und Serien online ansehen: Neuerscheinungen, bestbewertete Filme, Trailer und Empfehlungen.', movie: 'Film', tv: 'Serie', similar: 'Mehr', home: 'Startseite' },
    it: { tmdb: 'it-IT', name: 'Italiano', watch: 'Guarda online', site: 'KinoBaza — film e serie TV online', siteDesc: 'Guarda film e serie TV online: novità, film più votati, trailer e consigli.', movie: 'film', tv: 'serie TV', similar: 'Altro', home: 'Home' },
    es: { tmdb: 'es-ES', name: 'Español', watch: 'Ver online', site: 'KinoBaza — películas y series online', siteDesc: 'Ver películas y series online: estrenos, películas mejor valoradas, tráilers y recomendaciones.', movie: 'película', tv: 'serie', similar: 'Más', home: 'Inicio' },
    fr: { tmdb: 'fr-FR', name: 'Français', watch: 'Regarder en ligne', site: 'KinoBaza — films et séries en ligne', siteDesc: 'Regardez des films et séries en ligne : nouveautés, films les mieux notés, bandes-annonces et recommandations.', movie: 'film', tv: 'série', similar: 'Plus', home: 'Accueil' },
    ru: { tmdb: 'ru-RU', name: 'Русский', watch: 'Смотреть онлайн', site: 'KinoBaza — фильмы и сериалы онлайн', siteDesc: 'Смотрите фильмы и сериалы онлайн: новинки, лучшие фильмы, трейлеры и рекомендации.', movie: 'фильм', tv: 'сериал', similar: 'Ещё', home: 'Главная' }
};
const MOVIE_PAGES = 60; // 60 × 20 = 1200 фільмів кожною мовою
const TV_PAGES = 20;    // 20 × 20 = 400 серіалів

const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function loader(lang) {
    return `<script>(function(){try{sessionStorage.setItem('kb_path_lang','${lang}')}catch(e){}fetch('/index.html',{cache:'no-cache'}).then(function(r){if(!r.ok)throw 0;return r.text();}).then(function(h){h=h.replace(/<head([^>]*)>/i,'<head$1><base href="/">');document.open();document.write(h);document.close();}).catch(function(){location.replace('/');});})();</script>`;
}

function altLinks(alts) {
    if (!alts) return '';
    const out = Object.entries(alts).map(([l, p]) => `<link rel="alternate" hreflang="${l}" href="${SITE_URL}${p}">`);
    if (alts.uk) out.push(`<link rel="alternate" hreflang="x-default" href="${SITE_URL}${alts.uk}">`);
    return out.join('\n');
}

function stub(lang, it) {
    const L = LANGS[lang];
    const year = it.year ? ` (${it.year})` : '';
    const title = `${it.title}${year} — ${L.watch} | KinoBaza`;
    const desc = (it.overview || `${it.title}${year} — ${L.watch}.`).slice(0, 160);
    const url = SITE_URL + it.path;
    const image = it.backdrop ? `${IMG}w1280${it.backdrop}` : (it.poster ? `${IMG}w500${it.poster}` : `${SITE_URL}/icons/icon-512x512.png`);
    const ld = { '@context': 'https://schema.org', '@type': it.type === 'tv' ? 'TVSeries' : 'Movie', name: it.title, url, image, inLanguage: lang,
        description: it.overview || undefined, datePublished: it.date || undefined,
        aggregateRating: it.votes > 0 ? { '@type': 'AggregateRating', ratingValue: it.rating, bestRating: 10, ratingCount: it.votes } : undefined };
    return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
${altLinks(it.alternates)}
<meta property="og:type" content="${it.type === 'tv' ? 'video.tv_show' : 'video.movie'}">
<meta property="og:site_name" content="KinoBaza">
<meta property="og:locale" content="${L.tmdb.replace('-', '_')}">
<meta property="og:title" content="${esc(it.title + year)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:url" content="${esc(url)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="robots" content="max-image-preview:large">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<style>body{margin:0;background:#0d0d0d;color:#eee;font-family:system-ui,sans-serif}main{max-width:820px;margin:0 auto;padding:24px}img{max-width:200px;border-radius:8px;float:left;margin:0 20px 12px 0}a{color:#e50914}</style>
</head>
<body>
<main>
<nav style="font-size:13px"><a href="/${lang}/" style="color:#888">KinoBaza</a> ›</nav>
<h1>${esc(it.title + year)}</h1>
${it.poster ? `<img src="${IMG}w300${it.poster}" alt="${esc(it.title)}" width="200">` : ''}
<p>${esc(it.overview || '')}</p>
${it.related && it.related.length ? `<h2>${esc(L.similar)}</h2><ul>${it.related.map(r => `<li><a href="${esc(r.path)}">${esc(r.title)}${r.year ? ` (${r.year})` : ''}</a></li>`).join('')}</ul>` : ''}
<p>${Object.entries(it.alternates || {}).filter(([l]) => l !== lang).map(([l, p]) => `<a href="${p}" hreflang="${l}">${l.toUpperCase()}</a>`).join(' · ')}</p>
</main>
${loader(lang)}
</body>
</html>
`;
}

function homeStub(lang, top) {
    const L = LANGS[lang];
    const alts = Object.fromEntries([['uk', '/'], ...Object.keys(LANGS).map(l => [l, `/${l}/`])]);
    return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(L.site)}</title>
<meta name="description" content="${esc(L.siteDesc)}">
<link rel="canonical" href="${SITE_URL}/${lang}/">
${altLinks(alts)}
<meta property="og:title" content="${esc(L.site)}">
<meta property="og:description" content="${esc(L.siteDesc)}">
<meta property="og:image" content="${SITE_URL}/icons/icon-512x512.png">
<meta property="og:url" content="${SITE_URL}/${lang}/">
<link rel="icon" href="/favicon.ico" sizes="48x48">
</head>
<body>
<main><h1>${esc(L.site)}</h1><p>${esc(L.siteDesc)}</p>
<ul>${top.slice(0, 60).map(t => `<li><a href="${esc(t.path)}">${esc(t.title)}${t.year ? ` (${t.year})` : ''}</a></li>`).join('')}</ul></main>
${loader(lang)}
</body>
</html>
`;
}

/**
 * ctx: { fetchLang(endpoint, page, tmdbLang), mkItem, moviePath, slugify }
 * ukItems: українські сторінки (масив з generate-sitemap). Отримують it.alternates.
 * Повертає масив мовних елементів (кожен з path, lang, alternates).
 */
async function buildLangPages(ukItems, ctx) {
    const byKey = new Map(ukItems.map(it => [`${it.type}:${it.id}`, it]));
    const alts = new Map(); // key -> { uk: path, en: path, ... }
    ukItems.forEach(it => alts.set(`${it.type}:${it.id}`, { uk: it.path }));
    const perLang = {};
    for (const lang of Object.keys(LANGS)) {
        const L = LANGS[lang];
        const list = [];
        for (const [type, pages] of [['movie', MOVIE_PAGES], ['tv', TV_PAGES]]) {
            for (let page = 1; page <= pages; page++) {
                try {
                    const d = await ctx.fetchLang(`/discover/${type}`, page, L.tmdb);
                    (d.results || []).forEach(m => {
                        if (!m.poster_path) return;
                        const base = ctx.mkItem(m, type);
                        if (!base) return;
                        const it = { ...base, lang, path: `/${lang}${base.path}` };
                        list.push(it);
                        const k = `${type}:${m.id}`;
                        if (!alts.has(k)) alts.set(k, {});
                        alts.get(k)[lang] = it.path;
                    });
                } catch (e) {}
            }
        }
        perLang[lang] = list;
        console.log(`   🌍 ${lang}: ${list.length}`);
    }
    // hreflang для всіх версій + «Більше» (той самий жанр)
    const out = [];
    for (const [lang, list] of Object.entries(perLang)) {
        const byGenre = {};
        list.forEach(it => (it.genres || []).forEach(g => (byGenre[g] = byGenre[g] || []).push(it)));
        list.forEach(it => {
            it.alternates = alts.get(`${it.type}:${it.id}`);
            const g = (it.genres || [])[0];
            it.related = g ? (byGenre[g] || []).filter(o => o !== it && o.type === it.type).slice(0, 10) : [];
            out.push(it);
        });
    }
    ukItems.forEach(it => { const a = alts.get(`${it.type}:${it.id}`); if (a && Object.keys(a).length > 1) it.alternates = a; });
    out.perLang = perLang;
    return out;
}

function writeLangPages(items, rootDir) {
    Object.keys(LANGS).forEach(l => fs.rmSync(path.join(rootDir, l), { recursive: true, force: true }));
    const seen = new Set();
    items.forEach(it => {
        if (seen.has(it.path)) return; seen.add(it.path);
        const dir = path.join(rootDir, it.path);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'index.html'), stub(it.lang, it));
    });
    Object.entries(items.perLang || {}).forEach(([lang, list]) => {
        const dir = path.join(rootDir, lang);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'index.html'), homeStub(lang, [...list].sort((a, b) => b.votes - a.votes)));
    });
    return seen.size;
}

module.exports = { LANGS, buildLangPages, writeLangPages, altLinks };
