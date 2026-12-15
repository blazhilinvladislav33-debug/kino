// Генерує sitemap.xml і статичні SEO-сторінки /movie/<id>-<slug>/ та /tv/<id>-<slug>/.
// Кожна така сторінка має свій <title>, опис, Open Graph (превʼю в Telegram/Facebook) і
// після відкриття в браузері завантажує звичайний сайт, не змінюючи адреси.
const fs = require('fs');
const path = require('path');
const https = require('https');

// Ключ краще зберігати в секреті репозиторію TMDB_KEY (Settings → Secrets and variables → Actions)
const TMDB_KEY = process.env.TMDB_KEY || '04c35731a5ee918f014970082a0088b1';
const SITE_URL = 'https://kinobaza.site';
const IMG = 'https://image.tmdb.org/t/p/';
const MOVIES_PAGES = 150; // 150 сторінок * 20 = 3000 фільмів
const TV_PAGES = 50;      // 50 сторінок * 20 = 1000 серіалів
// Жанри — ті самі slug, що й у index.html (GENRE_SLUGS)
const GENRES = [
    { slug: 'action', id: 28, name: 'Бойовики' }, { slug: 'adventure', id: 12, name: 'Пригоди' }, { slug: 'comedy', id: 35, name: 'Комедії' },
    { slug: 'crime', id: 80, name: 'Кримінал' }, { slug: 'documentary', id: 99, name: 'Документальні' }, { slug: 'drama', id: 18, name: 'Драми' },
    { slug: 'family', id: 10751, name: 'Сімейні' }, { slug: 'fantasy', id: 14, name: 'Фентезі' }, { slug: 'history', id: 36, name: 'Історичні' },
    { slug: 'horror', id: 27, name: 'Жахи' }, { slug: 'music', id: 10402, name: 'Музичні' }, { slug: 'mystery', id: 9648, name: 'Детективи' },
    { slug: 'romance', id: 10749, name: 'Мелодрами' }, { slug: 'science-fiction', id: 878, name: 'Фантастика' }, { slug: 'thriller', id: 53, name: 'Трилери' },
    { slug: 'war', id: 10752, name: 'Військові' }, { slug: 'western', id: 37, name: 'Вестерни' }
];
const GENRE_BY_ID = Object.fromEntries(GENRES.map(g => [g.id, g]));
const CATEGORIES = [
    { slug: 'movie', title: 'Каталог фільмів', desc: 'Фільми онлайн українською: фільтри за жанром, роком, країною та рейтингом.' },
    { slug: 'tv', title: 'Каталог серіалів', desc: 'Серіали онлайн українською: фільтри за жанром, роком, країною та рейтингом.' },
    { slug: 'animation', title: 'Мультфільми', desc: 'Мультфільми онлайн українською для дітей і дорослих.' },
    { slug: 'top', title: 'Найкращі фільми', desc: 'Фільми з найвищим рейтингом глядачів.' },
    { slug: 'classic', title: 'Класика кіно', desc: 'Класичні фільми до 2000 року з найвищим рейтингом.' }
];

// Та сама транслітерація, що й на сайті (index.html → slugify)
const _SLUG_MAP = {'а':'a','б':'b','в':'v','г':'h','ґ':'g','д':'d','е':'e','є':'ie','ж':'zh','з':'z','и':'y','і':'i','ї':'i','й':'i','к':'k','л':'l','м':'m','н':'n','о':'o','п':'p','р':'r','с':'s','т':'t','у':'u','ф':'f','х':'kh','ц':'ts','ч':'ch','ш':'sh','щ':'shch','ь':'','ю':'iu','я':'ia','ё':'e','ы':'y','э':'e','ъ':'','ı':'i','ß':'ss','æ':'ae','ø':'o','œ':'oe','ł':'l','đ':'d'};
function slugify(text) {
    let str = String(text || '').toLowerCase();
    str = Array.from(str).map(ch => (_SLUG_MAP[ch] !== undefined ? _SLUG_MAP[ch] : ch)).join('');
    str = str.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    return str.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/g, '');
}
function moviePath(type, id, title, originalTitle) {
    const slug = slugify(title) || slugify(originalTitle);
    return `/${type}/${id}${slug ? '-' + slug : ''}`;
}
function esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Запит до TMDB іншою мовою (для /en/, /pl/ ...)
function fetchLang(endpoint, page, tmdbLang) {
    return new Promise((resolve, reject) => {
        const url = `https://api.themoviedb.org/3${endpoint}?api_key=${TMDB_KEY}&language=${tmdbLang}&sort_by=popularity.desc&page=${page}`;
        https.get(url, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
        }).on('error', err => reject(err));
    });
}

function fetchTMDB(endpoint, page, extra = '') {
    return new Promise((resolve, reject) => {
        const sort = /sort_by=/.test(extra) ? '' : '&sort_by=popularity.desc';
        const url = `https://api.themoviedb.org/3${endpoint}?api_key=${TMDB_KEY}&language=uk-UA` + (page ? `${endpoint.startsWith('/discover') ? sort : ''}&page=${page}` : '') + extra;
        https.get(url, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
        }).on('error', err => reject(err));
    });
}

// HTML статичної сторінки фільму
function crumbsFor(item) {
    const parts = [{ name: 'КіноБаза', path: '/' }];
    if (item.type === 'category') { parts.push({ name: item.title, path: item.path }); return parts; }
    if (item.type === 'tv') parts.push({ name: 'Серіали', path: '/category/tv' });
    else {
        const g = (item.genres || []).map(id => GENRE_BY_ID[id]).find(Boolean);
        parts.push(g ? { name: g.name, path: `/category/${g.slug}` } : { name: 'Фільми', path: '/category/movie' });
    }
    parts.push({ name: item.title, path: item.path });
    return parts;
}

function stubHtml(item) {
    const isTv = item.type === 'tv';
    const isCat = item.type === 'category';
    const year = item.year ? ` (${item.year})` : '';
    const title = isCat ? `${item.title} — дивитись онлайн | КіноБаза` : `${item.title}${year} — дивитись онлайн${isTv ? ' серіал' : ''} | КіноБаза`;
    const desc = (item.overview || `${item.title}${year} — дивитись онлайн українською на КіноБазі.`).slice(0, 160);
    const url = SITE_URL + item.path;
    const image = item.backdrop ? `${IMG}w1280${item.backdrop}` : (item.poster ? `${IMG}w500${item.poster}` : `${SITE_URL}/icons/icon-512x512.png`);
    const ld = isCat ? { '@context': 'https://schema.org', '@type': 'CollectionPage', name: item.title, url, description: item.overview } : {
        '@context': 'https://schema.org',
        '@type': isTv ? 'TVSeries' : 'Movie',
        name: item.title,
        url,
        image,
        description: item.overview || undefined,
        datePublished: item.date || undefined,
        aggregateRating: item.votes > 0 ? { '@type': 'AggregateRating', ratingValue: item.rating, bestRating: 10, ratingCount: item.votes } : undefined,
        trailer: item.trailer ? {
            '@type': 'VideoObject', name: `${item.title} — трейлер`, description: item.overview || `Трейлер ${item.title}`,
            thumbnailUrl: `https://i.ytimg.com/vi/${item.trailer.key}/hqdefault.jpg`, embedUrl: `https://www.youtube.com/embed/${item.trailer.key}`,
            uploadDate: item.trailer.date || item.date || undefined
        } : undefined
    };
    return `<!DOCTYPE html>
<html lang="uk">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
${item.alternates ? require('./tools/lang-pages.js').altLinks(item.alternates) : ''}
<meta property="og:type" content="${isCat ? 'website' : (isTv ? 'video.tv_show' : 'video.movie')}">
<meta property="og:site_name" content="КіноБаза">
<meta property="og:title" content="${esc(item.title + year)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:url" content="${esc(url)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#e50914">
<meta name="robots" content="max-image-preview:large">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbsFor(item).map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: SITE_URL + c.path })) }).replace(/</g, '\\u003c')}</script>
<style>body{margin:0;background:#0d0d0d;color:#eee;font-family:system-ui,sans-serif}main{max-width:820px;margin:0 auto;padding:24px}img{max-width:200px;border-radius:8px;float:left;margin:0 20px 12px 0}a{color:#e50914}</style>
</head>
<body>
<main>
<nav style="font-size:13px;color:#888">${crumbsFor(item).slice(0, -1).map(c => `<a href="${c.path}" style="color:#888">${esc(c.name)}</a>`).join(' › ')} ›</nav>
<h1>${esc(item.title + year)}</h1>
${item.poster ? `<img src="${IMG}w300${item.poster}" alt="${esc(item.title)}" width="200">` : ''}
<p>${esc(item.overview || '')}</p>
${item.trailer ? `<p><a href="https://www.youtube.com/watch?v=${esc(item.trailer.key)}" rel="noopener">▶ Трейлер: ${esc(item.title)}</a></p>` : ''}
${(item.genreLinks || []).length ? `<p>Жанри: ${item.genreLinks.map(g => `<a href="/category/${g.slug}">${esc(g.name)}</a>`).join(', ')}</p>` : ''}
${item.similarPath ? `<p><a href="${item.similarPath}">${item.type === 'tv' ? 'Серіали' : 'Фільми'}, схожі на «${esc(item.title)}» →</a></p>` : ''}
${item.yearPath ? `<p><a href="${item.yearPath}">Найкращі фільми ${esc(item.year)} року →</a></p>` : ''}
${(item.seasons || []).length ? `<p>Сезони: ${item.seasons.map(x => `<a href="${x.path}">${x.n} сезон</a>`).join(', ')}</p>` : ''}
${(item.related || []).length ? `<h2>${item.type === 'category' ? 'Популярне' : 'Схожі'}</h2><ul>${item.related.map(r => `<li><a href="${esc(r.path)}">${esc(r.title)}${r.year ? ` (${r.year})` : ''}</a></li>`).join('')}</ul>` : ''}
<p><a href="/">КіноБаза — фільми та серіали онлайн</a></p>
</main>
<script>
(function(){
  // Завантажуємо сам сайт, адреса лишається /${item.type}/...
  fetch('/index.html',{cache:'no-cache'}).then(function(r){if(!r.ok)throw 0;return r.text();}).then(function(h){
    h=h.replace(/<head([^>]*)>/i,'<head$1><base href="/">');
    document.open();document.write(h);document.close();
  }).catch(function(){location.replace(${isCat ? "'/'" : `'/?id=${item.id}&type=${item.type}'`});});
})();
</script>
</body>
</html>
`;
}

function mkItem(m, type) {
    const title = m.title || m.name || m.original_title || m.original_name;
    if (!title) return null;
    const date = m.release_date || m.first_air_date || '';
    return {
        id: m.id, type, title,
        path: moviePath(type, m.id, title, m.original_title || m.original_name),
        overview: m.overview || '', poster: m.poster_path || '', backdrop: m.backdrop_path || '',
        date, year: date.slice(0, 4), rating: m.vote_average || 0, votes: m.vote_count || 0,
        genres: m.genre_ids || []
    };
}

async function collect(type, pages) {
    const items = [];
    const ep = type === 'tv' ? '/discover/tv' : '/discover/movie';
    for (let page = 1; page <= pages; page++) {
        try {
            const data = await fetchTMDB(ep, page);
            (data && data.results || []).forEach(m => { const it = mkItem(m, type); if (it) items.push(it); });
            if (page % 10 === 0) console.log(`   ${type}: ${page}/${pages}`);
        } catch (e) { console.error(`Помилка на сторінці ${type} ${page}`); }
    }
    return items;
}

// Офіційні трейлери з YouTube (TMDB /videos): українською, інакше англійською
async function attachTrailers(items, concurrency = 8) {
    let i = 0, found = 0;
    async function worker() {
        while (i < items.length) {
            const it = items[i++];
            try {
                const d = await fetchTMDB(`/${it.type}/${it.id}/videos`, 0, '&include_video_language=uk,en,null');
                const vids = (d && d.results || []).filter(v => v.site === 'YouTube' && v.key && (v.type === 'Trailer' || v.type === 'Teaser'));
                vids.sort((a, b) => (a.iso_639_1 === 'uk' ? 0 : 1) - (b.iso_639_1 === 'uk' ? 0 : 1) || (a.type === 'Trailer' ? 0 : 1) - (b.type === 'Trailer' ? 0 : 1) || (b.official ? 1 : 0) - (a.official ? 1 : 0));
                if (vids[0]) { it.trailer = { key: vids[0].key, name: vids[0].name || '', date: (vids[0].published_at || '').slice(0, 10) }; found++; }
            } catch (e) {}
        }
    }
    await Promise.all(Array.from({ length: concurrency }, worker));
    console.log(`   🎞️ Трейлерів знайдено: ${found}`);
}

// Пов'язані сторінки: той самий жанр, найпопулярніші (для внутрішніх посилань)
function relatedFor(it, byGenre) {
    const g = it.genres[0];
    if (!g || !byGenre[g]) return [];
    return byGenre[g].filter(o => o !== it && o.type === it.type).slice(0, 12);
}

function writePages(items, rootDir) {
    // Повністю перебудовуємо папки movie/ і tv/, щоб не лишалось застарілих сторінок
    ['movie', 'tv', 'category'].forEach(d => fs.rmSync(path.join(rootDir, d), { recursive: true, force: true }));
    const byGenre = {};
    items.forEach(it => (it.genres || []).forEach(g => { (byGenre[g] = byGenre[g] || []).push(it); }));
    Object.values(byGenre).forEach(arr => arr.sort((a, b) => b.votes - a.votes));
    items.forEach(it => {
        it.related = relatedFor(it, byGenre);
        it.genreLinks = it.type === 'movie' ? (it.genres || []).map(g => GENRE_BY_ID[g]).filter(Boolean) : [];
    });
    const seen = new Set();
    // Сторінки жанрів /category/<slug>
    GENRES.forEach(g => {
        const dir = path.join(rootDir, 'category', g.slug);
        fs.mkdirSync(dir, { recursive: true });
        const top = (byGenre[g.id] || []).filter(o => o.type === 'movie').slice(0, 40);
        fs.writeFileSync(path.join(dir, 'index.html'), stubHtml({ id: 0, type: 'category', title: `${g.name} — фільми`, overview: `${g.name} онлайн українською: найпопулярніші фільми жанру на КіноБазі.`, path: `/category/${g.slug}`, poster: '', backdrop: '', votes: 0, related: top }));
    });
    // Сторінки каталогу (/category/movie тощо) — щоб працювали і на GitHub Pages
    CATEGORIES.forEach(c => {
        const dir = path.join(rootDir, 'category', c.slug);
        fs.mkdirSync(dir, { recursive: true });
        let pool = c.slug === 'tv' ? items.filter(o => o.type === 'tv') : c.slug === 'animation' ? (byGenre[16] || []) : items.filter(o => o.type === 'movie');
        if (c.slug === 'classic') pool = pool.filter(o => o.year && Number(o.year) <= 2000);
        const byRating = c.slug === 'top' || c.slug === 'classic';
        const top = [...pool].sort((a, b) => byRating ? (b.rating - a.rating) : (b.votes - a.votes)).filter(o => !byRating || o.votes > 1000).slice(0, 40);
        fs.writeFileSync(path.join(dir, 'index.html'), stubHtml({ id: 0, type: 'category', title: c.title, overview: c.desc, path: `/category/${c.slug}`, poster: '', backdrop: '', votes: 0, related: top }));
    });
    items.forEach(it => {
        if (seen.has(it.path)) return; seen.add(it.path);
        const dir = path.join(rootDir, it.path);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'index.html'), stubHtml(it));
    });
    return seen.size;
}

function sitemapXml(items, extraPages = [], langItems = []) {
    const today = new Date().toISOString().split('T')[0];
    const urls = [
        { loc: `${SITE_URL}/`, priority: '1.0' },
        { loc: `${SITE_URL}/category/movie`, priority: '0.9' },
        { loc: `${SITE_URL}/category/tv`, priority: '0.9' },
        { loc: `${SITE_URL}/category/animation`, priority: '0.8' },
        { loc: `${SITE_URL}/category/top`, priority: '0.8' },
        { loc: `${SITE_URL}/category/classic`, priority: '0.7' },
        ...GENRES.map(g => ({ loc: `${SITE_URL}/category/${g.slug}`, priority: '0.8' })),
        ...items.map(it => ({ loc: SITE_URL + it.path, priority: '0.7', it })),
        ...extraPages.filter(p => p.html).map(p => ({ loc: SITE_URL + p.path, priority: p.priority || '0.6' })),
        ...Object.keys(langItems.perLang || {}).map(l => ({ loc: `${SITE_URL}/${l}/`, priority: '0.8', alts: Object.fromEntries([['uk', '/'], ...Object.keys(langItems.perLang).map(x => [x, `/${x}/`])]) })),
        ...langItems.map(it => ({ loc: SITE_URL + it.path, priority: '0.6', alts: it.alternates }))
    ];
    urls.forEach(u => { if (u.it && u.it.alternates) u.alts = u.it.alternates; });
    if (urls[0]) urls[0].alts = Object.fromEntries([['uk', '/'], ...Object.keys(langItems.perLang || {}).map(x => [x, `/${x}/`])]);
    const altXml = (a) => !a || Object.keys(a).length < 2 ? '' : Object.entries(a).map(([l, p]) => `
    <xhtml:link rel="alternate" hreflang="${l}" href="${esc(SITE_URL + p)}"/>`).join('') + (a.uk ? `
    <xhtml:link rel="alternate" hreflang="x-default" href="${esc(SITE_URL + a.uk)}"/>` : '');
    const seen = new Set();
    const video = (it) => !it || !it.trailer ? '' : `
    <video:video>
      <video:thumbnail_loc>https://i.ytimg.com/vi/${esc(it.trailer.key)}/hqdefault.jpg</video:thumbnail_loc>
      <video:title>${esc(it.title + (it.year ? ` (${it.year})` : '') + ' — трейлер')}</video:title>
      <video:description>${esc((it.overview || `Трейлер ${it.title}`).slice(0, 2000))}</video:description>
      <video:player_loc>https://www.youtube.com/embed/${esc(it.trailer.key)}</video:player_loc>${it.trailer.date ? `
      <video:publication_date>${esc(it.trailer.date)}</video:publication_date>` : ''}
      <video:family_friendly>yes</video:family_friendly>
    </video:video>`;
    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.filter(u => !seen.has(u.loc) && seen.add(u.loc)).map(u => `  <url>
    <loc>${esc(u.loc)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>${u.priority}</priority>${altXml(u.alts)}${video(u.it)}
  </url>`).join('\n')}
</urlset>`;
}

async function main() {
    console.log('🎬 Збираємо фільми...');
    const movies = await collect('movie', MOVIES_PAGES);
    console.log('📺 Збираємо серіали...');
    const tv = await collect('tv', TV_PAGES);
    const all = [...movies, ...tv];
    if (all.length < 100) { console.error('❌ Замало даних від TMDB — нічого не змінюю'); process.exit(1); }
    console.log('🎞️ Шукаємо трейлери...');
    await attachTrailers(all);
    console.log('📚 Сторінки «Схожі на…», роки, країни, сезони...');
    const { buildExtraPages, writeExtraPages } = require('./tools/extra-pages.js');
    const { pages } = await buildExtraPages(all, { fetchTMDB, mkItem, moviePath, slugify, GENRE_BY_ID });
    console.log('🌍 Сторінки іншими мовами...');
    const { buildLangPages, writeLangPages } = require('./tools/lang-pages.js');
    const langItems = await buildLangPages(all, { fetchLang, mkItem, moviePath, slugify });
    const n = writePages(all, __dirname);
    writeExtraPages(pages, __dirname);
    const nl = writeLangPages(langItems, __dirname);
    console.log(`   🌍 мовних сторінок: ${nl}`);
    fs.writeFileSync(path.join(__dirname, 'sitemap.xml'), sitemapXml(all, pages, langItems));
    const cnt = (pre) => pages.filter(p => p.html && p.path.includes(pre)).length;
    console.log(`✅ ГОТОВО! Фільмів і серіалів: ${n}, жанрів: ${GENRES.length}, «Схожі на»: ${cnt('/similar/')}, роки: ${cnt('/year/')}, країни: ${cnt('/country/')}, сезони: ${cnt('/season/')}`);
}

if (require.main === module) main();
module.exports = { slugify, moviePath, stubHtml, writePages, sitemapXml, mkItem };
