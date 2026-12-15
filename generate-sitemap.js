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
const CATEGORIES = [
    { slug: 'movie', title: 'Каталог фільмів', desc: 'Фільми онлайн українською: фільтри за жанром, роком, країною та рейтингом.' },
    { slug: 'tv', title: 'Каталог серіалів', desc: 'Серіали онлайн українською: фільтри за жанром, роком, країною та рейтингом.' },
    { slug: 'animation', title: 'Мультфільми', desc: 'Мультфільми онлайн українською для дітей і дорослих.' },
    { slug: 'top', title: 'Найкращі фільми', desc: 'Фільми з найвищим рейтингом глядачів.' }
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

function fetchTMDB(endpoint, page) {
    return new Promise((resolve, reject) => {
        const url = `https://api.themoviedb.org/3${endpoint}?api_key=${TMDB_KEY}&language=uk-UA&sort_by=popularity.desc&page=${page}`;
        https.get(url, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
        }).on('error', err => reject(err));
    });
}

// HTML статичної сторінки фільму
function stubHtml(item) {
    const isTv = item.type === 'tv';
    const isCat = item.type === 'category';
    const year = item.year ? ` (${item.year})` : '';
    const title = isCat ? `${item.title} — дивитись онлайн | КіноБаза` : `${item.title}${year} — дивитись онлайн${isTv ? ' серіал' : ''} | КіноБаза`;
    const desc = (item.overview || `${item.title}${year} — дивитись онлайн українською на КіноБазі.`).slice(0, 160);
    const url = SITE_URL + item.path;
    const image = item.backdrop ? `${IMG}w780${item.backdrop}` : (item.poster ? `${IMG}w500${item.poster}` : `${SITE_URL}/icons/icon-512x512.png`);
    const ld = isCat ? { '@context': 'https://schema.org', '@type': 'CollectionPage', name: item.title, url, description: item.overview } : {
        '@context': 'https://schema.org',
        '@type': isTv ? 'TVSeries' : 'Movie',
        name: item.title,
        url,
        image,
        description: item.overview || undefined,
        datePublished: item.date || undefined,
        aggregateRating: item.votes > 0 ? { '@type': 'AggregateRating', ratingValue: item.rating, bestRating: 10, ratingCount: item.votes } : undefined
    };
    return `<!DOCTYPE html>
<html lang="uk">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="${isCat ? 'website' : (isTv ? 'video.tv_show' : 'video.movie')}">
<meta property="og:site_name" content="КіноБаза">
<meta property="og:title" content="${esc(item.title + year)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:url" content="${esc(url)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#e50914">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<style>body{margin:0;background:#0d0d0d;color:#eee;font-family:system-ui,sans-serif}main{max-width:820px;margin:0 auto;padding:24px}img{max-width:200px;border-radius:8px;float:left;margin:0 20px 12px 0}a{color:#e50914}</style>
</head>
<body>
<main>
<h1>${esc(item.title + year)}</h1>
${item.poster ? `<img src="${IMG}w300${item.poster}" alt="${esc(item.title)}" width="200">` : ''}
<p>${esc(item.overview || '')}</p>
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

async function collect(type, pages) {
    const items = [];
    const ep = type === 'tv' ? '/discover/tv' : '/discover/movie';
    for (let page = 1; page <= pages; page++) {
        try {
            const data = await fetchTMDB(ep, page);
            (data && data.results || []).forEach(m => {
                const title = m.title || m.name || m.original_title || m.original_name;
                if (!title) return;
                const date = m.release_date || m.first_air_date || '';
                items.push({
                    id: m.id, type, title,
                    path: moviePath(type, m.id, title, m.original_title || m.original_name),
                    overview: m.overview || '', poster: m.poster_path || '', backdrop: m.backdrop_path || '',
                    date, year: date.slice(0, 4), rating: m.vote_average || 0, votes: m.vote_count || 0
                });
            });
            if (page % 10 === 0) console.log(`   ${type}: ${page}/${pages}`);
        } catch (e) { console.error(`Помилка на сторінці ${type} ${page}`); }
    }
    return items;
}

function writePages(items, rootDir) {
    // Повністю перебудовуємо папки movie/ і tv/, щоб не лишалось застарілих сторінок
    ['movie', 'tv', 'category'].forEach(d => fs.rmSync(path.join(rootDir, d), { recursive: true, force: true }));
    const seen = new Set();
    // Сторінки каталогу (/category/movie тощо) — щоб працювали і на GitHub Pages
    CATEGORIES.forEach(c => {
        const dir = path.join(rootDir, 'category', c.slug);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'index.html'), stubHtml({ id: 0, type: 'category', title: c.title, overview: c.desc, path: `/category/${c.slug}`, poster: '', backdrop: '', votes: 0 }));
    });
    items.forEach(it => {
        if (seen.has(it.path)) return; seen.add(it.path);
        const dir = path.join(rootDir, it.path);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'index.html'), stubHtml(it));
    });
    return seen.size;
}

function sitemapXml(items) {
    const today = new Date().toISOString().split('T')[0];
    const urls = [
        { loc: `${SITE_URL}/`, priority: '1.0' },
        { loc: `${SITE_URL}/category/movie`, priority: '0.9' },
        { loc: `${SITE_URL}/category/tv`, priority: '0.9' },
        { loc: `${SITE_URL}/category/animation`, priority: '0.8' },
        { loc: `${SITE_URL}/category/top`, priority: '0.8' },
        ...items.map(it => ({ loc: SITE_URL + it.path, priority: '0.7' }))
    ];
    const seen = new Set();
    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.filter(u => !seen.has(u.loc) && seen.add(u.loc)).map(u => `  <url>
    <loc>${esc(u.loc)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>${u.priority}</priority>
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
    const n = writePages(all, __dirname);
    fs.writeFileSync(path.join(__dirname, 'sitemap.xml'), sitemapXml(all));
    console.log(`✅ ГОТОВО! Сторінок: ${n}, посилань у sitemap: ${n + 5}`);
}

if (require.main === module) main();
module.exports = { slugify, moviePath, stubHtml, writePages, sitemapXml };
