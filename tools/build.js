// Збирає сайт у папку _site для GitHub Pages.
// index.html лишається одним файлом для редагування, а при публікації великі вбудовані
// <script> і <style> виносяться в /assets/*.js|css з хешем у назві. Браузер і service worker
// кешують їх надовго, тому повторне відкриття сайту і сторінок фільмів значно швидше.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, '_site');
const SKIP = new Set(['.git', '.github', '_site', 'node_modules', 'tools', 'netlify']);
const MIN_SIZE = 2048; // дрібні блоки лишаємо вбудованими

function copyDir(src, dst) {
    fs.mkdirSync(dst, { recursive: true });
    for (const e of fs.readdirSync(src, { withFileTypes: true })) {
        if (SKIP.has(e.name) && src === ROOT) continue;
        const s = path.join(src, e.name), d = path.join(dst, e.name);
        if (e.isDirectory()) copyDir(s, d);
        else if (e.isFile()) fs.copyFileSync(s, d);
    }
}

function hash(text) { return crypto.createHash('sha256').update(text).digest('hex').slice(0, 10); }

function splitHtml(html, assetsDir) {
    let out = '', pos = 0, made = 0;
    const lower = html.toLowerCase();
    while (true) {
        const si = lower.indexOf('<script', pos), st = lower.indexOf('<style', pos);
        if (si === -1 && st === -1) break;
        const isScript = st === -1 || (si !== -1 && si < st);
        const start = isScript ? si : st;
        const tagEnd = html.indexOf('>', start);
        const openTag = html.slice(start, tagEnd + 1);
        const closeTok = isScript ? '</script>' : '</style>';
        const closeAt = lower.indexOf(closeTok, tagEnd);
        if (tagEnd === -1 || closeAt === -1) break;
        const body = html.slice(tagEnd + 1, closeAt);
        out += html.slice(pos, start);
        pos = closeAt + closeTok.length;

        const plainScript = isScript && !/\bsrc\s*=/i.test(openTag) && !/type\s*=\s*["']?(application\/ld\+json|module|text\/template)/i.test(openTag);
        if ((isScript && !plainScript) || body.length < MIN_SIZE || (!isScript && /\bmedia\s*=/i.test(openTag))) {
            out += html.slice(start, pos); // лишаємо як є
            continue;
        }
        const ext = isScript ? 'js' : 'css';
        const name = `${isScript ? 'app' : 'style'}-${hash(body)}.${ext}`;
        fs.writeFileSync(path.join(assetsDir, name), body);
        out += isScript ? `<script src="/assets/${name}"></script>` : `<link rel="stylesheet" href="/assets/${name}">`;
        made++;
    }
    out += html.slice(pos);
    return { html: out, made };
}

const { slugify, moviePath } = require('../generate-sitemap.js');
const SITE_URL = 'https://kinobaza.site';
const { esc, fmtDate, LOADER, PAGE_CSS, shell } = require('./page-shell.js');

// ---- Добірки: окрема сторінка на кожну статтю + сторінка-список
function buildCollections(out) {
    let list = [];
    try { list = JSON.parse(fs.readFileSync(path.join(ROOT, 'collections.json'), 'utf8')); } catch (e) { return []; }
    const titleCount = {};
    list.forEach(c => { titleCount[c.title] = (titleCount[c.title] || 0) + 1; });
    const dir = path.join(out, 'collections');
    fs.mkdirSync(dir, { recursive: true });
    const urls = [];
    const items = list.filter(c => c && c.title && Array.isArray(c.movies) && c.movies.length).map(c => {
        // Однакові заголовки (шаблонні добірки) розрізняємо датою
        const fullTitle = titleCount[c.title] > 1 ? `${c.title} — ${fmtDate(c.date)}` : c.title;
        const slug = `${c.id}-${slugify(c.title) || 'dobirka'}`;
        return { ...c, fullTitle, path: `/collections/${slug}/` };
    });
    items.forEach(c => {
        const url = SITE_URL + c.path;
        const movies = c.movies.map(m => ({ ...m, href: moviePath(m.type === 'tv' ? 'tv' : 'movie', m.id, m.title) }));
        const desc = String(c.description || '').replace(/\s+/g, ' ').slice(0, 160);
        const bd = (movies.find(m => m.backdrop) || {}).backdrop;
        const bigImage = bd ? `https://image.tmdb.org/t/p/w1280${bd}` : (movies[0] && movies[0].poster);
        c.image = bigImage;
        const body = `<div class="crumbs"><a href="/">КіноБаза</a> › <a href="/collections/">Добірки</a> ›</div>
<h1>${esc(c.fullTitle)}</h1>
<div class="date">${esc(fmtDate(c.date))}</div>
${bd ? `<img class="hero" src="${esc(bigImage)}" alt="${esc(c.fullTitle)}" width="1280" height="720">` : ''}
<div class="lead">${esc(c.description || '')}</div>
${movies.some(m => m.director || m.genres || m.rating) ? `<ul class="rows">${movies.map((m, i) => `<li>
${m.poster ? `<a href="${esc(m.href)}"><img src="${esc(String(m.poster).replace('/w500/', '/w342/'))}" alt="${esc(m.title)}" loading="lazy"></a>` : ''}
<div><h3>${i + 1}. <a href="${esc(m.href)}">${esc(m.title)}</a>${m.year ? ` <span class="meta">(${esc(m.year)})</span>` : ''}</h3>
<div class="meta">${[m.rating ? `★ ${m.rating}` : '', m.runtime ? `${m.runtime} хв` : '', m.seasons ? `${m.seasons} сез.` : '', (m.genres || []).join(', ')].filter(Boolean).map(esc).join(' · ')}</div>
${m.tagline ? `<p><i>«${esc(m.tagline)}»</i></p>` : ''}
${m.blurb ? `<p>${esc(m.blurb)}</p>` : ''}
${m.director || (m.cast || []).length ? `<p class="meta">${m.director ? `${m.type === 'tv' ? 'Автори' : 'Режисер'}: ${esc(m.director)}` : ''}${m.director && (m.cast || []).length ? ' · ' : ''}${(m.cast || []).length ? `У ролях: ${esc(m.cast.join(', '))}` : ''}</p>` : ''}
<a class="btn" href="${esc(m.href)}" style="padding:7px 14px;font-size:14px">▶ Дивитися</a></div></li>`).join('')}</ul>` : `<div class="movies">${movies.map(m => `<a href="${esc(m.href)}">${m.poster ? `<img src="${esc(String(m.poster).replace('/w500/', '/w342/'))}" alt="${esc(m.title)}" loading="lazy">` : ''}<b>${esc(m.title)}</b>${m.blurb ? `<span style="font-size:13px;color:#aaa">${esc(m.blurb)}</span>` : ''}</a>`).join('')}</div>`}`;
        const ld = { '@context': 'https://schema.org', '@type': 'Article', headline: c.fullTitle, description: desc, datePublished: c.date, dateModified: c.date, url,
            image: [bigImage], publisher: { '@type': 'Organization', name: 'КіноБаза', logo: { '@type': 'ImageObject', url: 'https://kinobaza.site/icons/icon-512x512.png' } }, author: { '@type': 'Organization', name: 'КіноБаза' },
            mainEntity: { '@type': 'ItemList', itemListElement: movies.map((m, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE_URL + m.href, name: m.title })) } };
        const d = path.join(out, c.path);
        fs.mkdirSync(d, { recursive: true });
        fs.writeFileSync(path.join(d, 'index.html'), shell({ title: `${c.fullTitle} | КіноБаза`, desc, url, image: bigImage, body, ld }));
        urls.push(url);
    });
    const indexBody = `<div class="crumbs"><a href="/">КіноБаза</a> ›</div><h1>🍿 Добірки фільмів</h1>
<p class="lead">Тематичні добірки фільмів і серіалів від редакції КіноБази.</p>
<ul class="list">${items.map(c => `<li><a href="${c.path}">${esc(c.fullTitle)}</a><p>${esc(String(c.description || '').slice(0, 180))}${(c.description || '').length > 180 ? '…' : ''}</p></li>`).join('')}</ul>`;
    fs.writeFileSync(path.join(dir, 'index.html'), shell({ title: 'Добірки фільмів і серіалів | КіноБаза', desc: 'Тематичні добірки фільмів і серіалів від редакції КіноБази.', url: `${SITE_URL}/collections/`, body: indexBody }));
    // Стара адреса collections.html → нова
    fs.writeFileSync(path.join(out, 'collections.html'), `<!DOCTYPE html><html lang="uk"><head><meta charset="utf-8"><link rel="canonical" href="${SITE_URL}/collections/"><meta http-equiv="refresh" content="0; url=/collections/"><title>Добірки | КіноБаза</title></head><body><a href="/collections/">Добірки</a></body></html>`);
    urls.unshift(`${SITE_URL}/collections/`);
    buildCollections.items = items;
    return urls;
}

// ---- Сторінки /page/<id> (текст з Firestore, як у футері сайту)
async function buildInfoPages(out) {
    const ids = { about: 'Про нас', contacts: 'Контакти', terms: 'Умови використання', dmca: 'DMCA', privacy: 'Політика конфіденційності' };
    const urls = [];
    for (const [id, defTitle] of Object.entries(ids)) {
        let title = defTitle, content = '';
        try {
            const r = await fetch(`https://firestore.googleapis.com/v1/projects/kinobaza-6c109/databases/(default)/documents/pages/${id}`);
            if (r.ok) { const j = await r.json(); title = (j.fields && j.fields.title && j.fields.title.stringValue) || defTitle; content = (j.fields && j.fields.content && j.fields.content.stringValue) || ''; }
        } catch (e) {}
        const url = `${SITE_URL}/page/${id}`;
        const plain = content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const d = path.join(out, 'page', id);
        fs.mkdirSync(d, { recursive: true });
        const html = shell({ title: `${title} | КіноБаза`, desc: plain.slice(0, 160) || `${title} — КіноБаза`, url, body: `<h1>${esc(title)}</h1>${content}` })
            .replace('</body>', `${LOADER}</body>`);
        fs.writeFileSync(path.join(d, 'index.html'), html);
        urls.push(url);
    }
    return urls;
}

function appendToSitemap(out, urls) {
    const p = path.join(out, 'sitemap.xml');
    if (!fs.existsSync(p) || !urls.length) return;
    const today = new Date().toISOString().split('T')[0];
    let xml = fs.readFileSync(p, 'utf8');
    const add = urls.filter(u => !xml.includes(`<loc>${u}</loc>`)).map(u => `  <url>\n    <loc>${esc(u)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.6</priority>\n  </url>`).join('\n');
    if (add) xml = xml.replace('</urlset>', add + '\n</urlset>');
    fs.writeFileSync(p, xml);
}

fs.rmSync(OUT, { recursive: true, force: true });
copyDir(ROOT, OUT);
const assetsDir = path.join(OUT, 'assets');
fs.mkdirSync(assetsDir, { recursive: true });

const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const { html, made } = splitHtml(src, assetsDir);
fs.writeFileSync(path.join(OUT, 'index.html'), html);
console.log(`✅ index.html ${Math.round(src.length / 1024)} КБ → ${Math.round(html.length / 1024)} КБ, винесено блоків: ${made}`);

// ---- RSS-стрічка добірок
function buildRss(out, items) {
    const rssDate = (d) => new Date(d).toUTCString();
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
<channel>
<title>КіноБаза — добірки фільмів</title>
<link>${SITE_URL}/collections/</link>
<atom:link href="${SITE_URL}/rss.xml" rel="self" type="application/rss+xml"/>
<description>Тематичні добірки фільмів і серіалів від КіноБази</description>
<language>uk</language>
${items.length ? `<lastBuildDate>${rssDate(items[0].date)}</lastBuildDate>` : ''}
${items.map(c => `<item>
<title>${esc(c.fullTitle)}</title>
<link>${SITE_URL}${c.path}</link>
<guid isPermaLink="true">${SITE_URL}${c.path}</guid>
<pubDate>${rssDate(c.date)}</pubDate>
<description>${esc(String(c.description || '') + '\n\n' + (c.movies || []).map(m => `• ${m.title}${m.year ? ` (${m.year})` : ''}`).join('\n'))}</description>
${c.image ? `<media:content url="${esc(c.image)}" medium="image"/><enclosure url="${esc(c.image)}" type="image/jpeg" length="0"/>` : ''}
</item>`).join('\n')}
</channel>
</rss>
`;
    fs.writeFileSync(path.join(out, 'rss.xml'), xml);
}

// ---- Web Stories (AMP) з добірок — потрапляють у Google Discover і пошук
const AMP_BOILER = `<style amp-boilerplate>body{-webkit-animation:-amp-start 8s steps(1,end) 0s 1 normal both;-moz-animation:-amp-start 8s steps(1,end) 0s 1 normal both;-ms-animation:-amp-start 8s steps(1,end) 0s 1 normal both;animation:-amp-start 8s steps(1,end) 0s 1 normal both}@-webkit-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@-moz-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@-ms-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@-o-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}</style><noscript><style amp-boilerplate>body{-webkit-animation:none;-moz-animation:none;-ms-animation:none;animation:none}</style></noscript>`;
function buildStories(out, items) {
    const urls = [];
    items.filter(c => (c.movies || []).length >= 4).slice(0, 30).forEach(c => {
        const slug = c.path.split('/').filter(Boolean).pop();
        const p = `/stories/${slug}/`;
        const url = SITE_URL + p;
        const poster = (m) => String(m.poster || '').replace('/w500/', '/w780/');
        const cover = poster(c.movies[0]);
        const pages = c.movies.slice(0, 8).map((m, i) => `
<amp-story-page id="m${i + 1}">
  <amp-story-grid-layer template="fill"><amp-img src="${esc(poster(m))}" width="780" height="1170" layout="responsive" alt="${esc(m.title)}"></amp-img></amp-story-grid-layer>
  <amp-story-grid-layer template="vertical" class="shade"><div class="txt"><span class="num">${i + 1}</span><h2>${esc(m.title)}${m.year ? ` <small>(${esc(m.year)})</small>` : ''}</h2>${m.blurb ? `<p>${esc(String(m.blurb).slice(0, 160))}</p>` : ''}</div></amp-story-grid-layer>
  <amp-story-page-outlink layout="nodisplay"><a href="${SITE_URL}${moviePath(m.type === 'tv' ? 'tv' : 'movie', m.id, m.title)}">Дивитися на КіноБазі</a></amp-story-page-outlink>
</amp-story-page>`).join('');
        const html = `<!doctype html>
<html amp lang="uk">
<head>
<meta charset="utf-8">
<title>${esc(c.fullTitle)}</title>
<link rel="canonical" href="${url}">
<meta name="viewport" content="width=device-width">
<meta name="description" content="${esc(String(c.description || '').slice(0, 160))}">
<meta name="robots" content="max-image-preview:large">
<script async src="https://cdn.ampproject.org/v0.js"></script>
<script async custom-element="amp-story" src="https://cdn.ampproject.org/v0/amp-story-1.0.js"></script>
${AMP_BOILER}
<style amp-custom>
amp-story{font-family:system-ui,-apple-system,sans-serif;color:#fff}
.shade{background:linear-gradient(to top,rgba(0,0,0,.92) 0%,rgba(0,0,0,.55) 40%,rgba(0,0,0,0) 70%);align-content:end;padding:28px 24px 40px}
.txt h1{font-size:30px;line-height:1.2;margin:0 0 10px}.txt h2{font-size:26px;line-height:1.2;margin:6px 0 8px}.txt h2 small{font-weight:400;opacity:.8;font-size:18px}
.txt p{font-size:16px;line-height:1.45;margin:0;opacity:.92}.num{display:inline-block;background:#e50914;border-radius:6px;padding:2px 10px;font-weight:800;font-size:18px}
.brand{font-weight:800;font-size:20px;margin-bottom:12px}.brand span{color:#e50914}
</style>
</head>
<body>
<amp-story standalone title="${esc(c.fullTitle)}" publisher="КіноБаза" publisher-logo-src="${SITE_URL}/icons/icon-96x96.png" poster-portrait-src="${esc(cover)}">
<amp-story-page id="cover">
  <amp-story-grid-layer template="fill"><amp-img src="${esc(cover)}" width="780" height="1170" layout="responsive" alt="${esc(c.fullTitle)}"></amp-img></amp-story-grid-layer>
  <amp-story-grid-layer template="vertical" class="shade"><div class="txt"><div class="brand">Кіно<span>База</span></div><h1>${esc(c.fullTitle)}</h1><p>${esc(String(c.description || '').slice(0, 180))}</p></div></amp-story-grid-layer>
</amp-story-page>${pages}
<amp-story-page id="end">
  <amp-story-grid-layer template="fill"><amp-img src="${esc(poster(c.movies[1] || c.movies[0]))}" width="780" height="1170" layout="responsive" alt=""></amp-img></amp-story-grid-layer>
  <amp-story-grid-layer template="vertical" class="shade"><div class="txt"><div class="brand">Кіно<span>База</span></div><h1>Уся добірка на сайті</h1><p>Описи, трейлери та ще більше фільмів.</p></div></amp-story-grid-layer>
  <amp-story-page-outlink layout="nodisplay"><a href="${SITE_URL}${c.path}">Відкрити добірку</a></amp-story-page-outlink>
</amp-story-page>
</amp-story>
</body>
</html>
`;
        const d = path.join(out, p);
        fs.mkdirSync(d, { recursive: true });
        fs.writeFileSync(path.join(d, 'index.html'), html);
        c.storyPath = p;
        urls.push(url);
    });
    return urls;
}

// ---- llms.txt: опис сайту для ChatGPT, Perplexity, Gemini та інших ШІ-пошуковиків
function buildLlms(out, items) {
    const exists = (rel) => fs.existsSync(path.join(out, rel));
    const dirs = (rel) => exists(rel) ? fs.readdirSync(path.join(out, rel)).filter(n => exists(path.join(rel, n, 'index.html'))) : [];
    const years = dirs('year').sort().reverse();
    const countries = dirs('country');
    const genres = dirs('category');
    const txt = `# КіноБаза

> КіноБаза (kinobaza.site) — український онлайн-кінотеатр і довідник фільмів та серіалів українською мовою: описи, рейтинги, трейлери, добірки, сезони серіалів і рекомендації «що подивитися».

Інтерфейс і описи — українською. Дані про фільми — з The Movie Database (TMDB). Кожен фільм має сторінку за адресою /movie/<id>-<назва>, серіал — /tv/<id>-<назва>.

## Розділи
- [Головна](${SITE_URL}/): новинки, популярне, продовжити перегляд
- [Каталог фільмів](${SITE_URL}/category/movie): фільтри за жанром, роком, країною, рейтингом
- [Каталог серіалів](${SITE_URL}/category/tv)
- [Найкращі фільми](${SITE_URL}/category/top)
- [Новорічні та різдвяні фільми](${SITE_URL}/new-year/)
- [Добірки від редакції](${SITE_URL}/collections/): тематичні добірки з описами

## Жанри
${genres.map(g => `- [${g}](${SITE_URL}/category/${g})`).join('\n')}

## Найкращі фільми за роками
${years.map(y => `- [Найкращі фільми ${y} року](${SITE_URL}/year/${y}/)`).join('\n')}

## Кіно за країнами
${countries.map(c => `- [${c}](${SITE_URL}/country/${c}/)`).join('\n')}

## Добірки
${items.slice(0, 30).map(c => `- [${c.fullTitle}](${SITE_URL}${c.path})`).join('\n')}

## Схожі фільми
Сторінки «Фільми, схожі на…» мають адреси ${SITE_URL}/similar/<id>-<назва>/ (наприклад ${SITE_URL}/similar/157336-interstellar/).

## Сезони серіалів
Списки серій з описами: ${SITE_URL}/tv/<id>-<назва>/season/<номер>/ (наприклад ${SITE_URL}/tv/1399-hra-prestoliv/season/1/).

## Інформація
- [Про нас](${SITE_URL}/page/about)
- [Контакти](${SITE_URL}/page/contacts)
- [Політика конфіденційності](${SITE_URL}/page/privacy)
- [Sitemap](${SITE_URL}/sitemap.xml)
- [RSS добірок](${SITE_URL}/rss.xml)
`;
    fs.writeFileSync(path.join(out, 'llms.txt'), txt);
}

(async () => {
    const colUrls = buildCollections(OUT);
    const items = buildCollections.items || [];
    const storyUrls = buildStories(OUT, items);
    buildRss(OUT, items);
    const pageUrls = await buildInfoPages(OUT);
    buildLlms(OUT, items);
    appendToSitemap(OUT, [...colUrls, ...storyUrls, ...pageUrls]);
    console.log(`✅ Добірок: ${Math.max(colUrls.length - 1, 0)}, Web Stories: ${storyUrls.length}, інфо-сторінок: ${pageUrls.length}, RSS і llms.txt`);
})();


