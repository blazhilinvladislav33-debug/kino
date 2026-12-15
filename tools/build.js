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
        const body = `<div class="crumbs"><a href="/">КіноБаза</a> › <a href="/collections/">Добірки</a> ›</div>
<h1>${esc(c.fullTitle)}</h1>
<div class="date">${esc(fmtDate(c.date))}</div>
${bd ? `<img class="hero" src="${esc(bigImage)}" alt="${esc(c.fullTitle)}" width="1280" height="720">` : ''}
<div class="lead">${esc(c.description || '')}</div>
<div class="movies">${movies.map(m => `<a href="${esc(m.href)}">${m.poster ? `<img src="${esc(String(m.poster).replace('/w500/', '/w342/'))}" alt="${esc(m.title)}" loading="lazy">` : ''}<b>${esc(m.title)}</b>${m.blurb ? `<span style="font-size:13px;color:#aaa">${esc(m.blurb)}</span>` : ''}</a>`).join('')}</div>`;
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

(async () => {
    const colUrls = buildCollections(OUT);
    const pageUrls = await buildInfoPages(OUT);
    appendToSitemap(OUT, [...colUrls, ...pageUrls]);
    console.log(`✅ Добірок: ${Math.max(colUrls.length - 1, 0)}, інфо-сторінок: ${pageUrls.length}`);
})();


