// Спільний шаблон статичних SEO-сторінок (добірки, «Схожі на…», роки, країни, сезони, інфо-сторінки)
const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const MONTHS = ['січня','лютого','березня','квітня','травня','червня','липня','серпня','вересня','жовтня','листопада','грудня'];
const fmtDate = (d) => { const x = new Date(d); return isNaN(x) ? '' : `${x.getDate()} ${MONTHS[x.getMonth()]} ${x.getFullYear()}`; };

// Завантажувач сайту для SEO-сторінок: показує сам сайт, адреса не змінюється
const LOADER = `<script>(function(){fetch('/index.html',{cache:'no-cache'}).then(function(r){if(!r.ok)throw 0;return r.text();}).then(function(h){h=h.replace(/<head([^>]*)>/i,'<head$1><base href="/">');document.open();document.write(h);document.close();}).catch(function(){});})();</script>`;

const PAGE_CSS = `.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:18px;margin-top:22px}
.cards a{color:#fff;text-decoration:none;display:block}.cards img{width:100%;aspect-ratio:2/3;object-fit:cover;border-radius:8px;background:#1a1a1a}
.cards b{display:block;font-size:14px;margin-top:6px;line-height:1.3}.cards small{color:#999;font-size:12px}
.rows{list-style:none;padding:0;margin:20px 0}.rows li{display:flex;gap:14px;background:#161616;border-radius:10px;padding:12px;margin-bottom:12px}
.rows img{width:92px;flex:0 0 92px;aspect-ratio:2/3;object-fit:cover;border-radius:6px;background:#222}.rows h3{margin:0 0 4px;font-size:17px}.rows h3 a{color:#fff;text-decoration:none}
.rows p{margin:4px 0 0;color:#aaa;font-size:14px}.meta{color:#999;font-size:13px}
.btn{display:inline-block;background:#e50914;color:#fff;text-decoration:none;font-weight:700;padding:11px 20px;border-radius:8px;margin:8px 0}
.tags{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0}.tags a{background:#1a1a1a;border:1px solid #2a2a2a;color:#ddd;border-radius:999px;padding:6px 12px;font-size:13px;text-decoration:none}
.hero{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:12px;margin:6px 0 14px;background:#1a1a1a}
body{margin:0;background:#0d0d0d;color:#e8e8e8;font-family:system-ui,-apple-system,sans-serif;line-height:1.65}
a{color:#e50914}header{padding:16px 20px;border-bottom:1px solid #222}header a{color:#fff;font-weight:800;font-size:22px;text-decoration:none}header a span{color:#e50914}
main{max-width:900px;margin:0 auto;padding:24px 20px 60px}.crumbs{font-size:13px;color:#888;margin-bottom:10px}.crumbs a{color:#888;text-decoration:none}
h1{font-size:30px;line-height:1.25;margin:0 0 8px}.date{color:#888;font-size:13px;margin-bottom:18px}.lead{font-size:17px;color:#ccc;white-space:pre-line}
.movies{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:18px;margin-top:26px}.movies a{color:#fff;text-decoration:none}
.movies img{width:100%;aspect-ratio:2/3;object-fit:cover;border-radius:8px;background:#1a1a1a}.movies b{display:block;font-size:14px;margin-top:6px}
.list{list-style:none;padding:0}.list li{background:#161616;border-left:4px solid #e50914;border-radius:8px;padding:16px 18px;margin-bottom:14px}
.list li a{color:#fff;font-size:18px;font-weight:700;text-decoration:none}.list li p{margin:6px 0 0;color:#aaa;font-size:14px}
footer{text-align:center;color:#666;font-size:13px;padding:30px}`;

function shell({ title, desc, url, image, body, ld }) {
    return `<!DOCTYPE html>
<html lang="uk">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="КіноБаза">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
${image ? `<meta property="og:image" content="${esc(image)}">\n<meta name="twitter:card" content="summary_large_image">` : ''}
<meta name="theme-color" content="#e50914">
<meta name="robots" content="max-image-preview:large">
<link rel="icon" href="/icons/icon-192x192.png">
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}
<style>${PAGE_CSS}</style>
</head>
<body>
<header><a href="/">Кіно<span>База</span></a></header>
<main>${body}</main>
<footer><a href="/">КіноБаза</a> · <a href="/collections/">Добірки</a> · <a href="/page/about">Про нас</a> · <a href="/page/privacy">Конфіденційність</a></footer>
</body>
</html>
`;
}


module.exports = { esc, fmtDate, LOADER, PAGE_CSS, shell, MONTHS };
