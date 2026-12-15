// IndexNow: повідомляє пошуковики (Bing, а через нього DuckDuckGo; також Seznam, Naver)
// і ChatGPT-пошук (через Bing) про нові та змінені сторінки одразу після публікації.
// Ключ підтверджується файлом /<KEY>.txt у корені сайту.
// Запуск: node tools/indexnow.js            — лише сторінки, змінені в останньому коміті
//         INDEXNOW_FULL=1 node tools/indexnow.js — усі адреси з sitemap.xml
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SITE = '_site';
const HOST = 'kinobaza.site';
const KEY = fs.readdirSync(ROOT).find(f => /^[0-9a-f]{32}\.txt$/.test(f)).replace('.txt', '');

const sitemap = fs.readFileSync(path.join(ROOT, SITE, 'sitemap.xml'), 'utf8');
const all = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].replace(/&amp;/g, '&'));
const inSitemap = new Set(all);

let urls = [];
if (process.env.INDEXNOW_FULL === '1' || process.env.INDEXNOW_FULL === 'true') {
    urls = all;
} else {
    let changed = [];
    try { changed = execSync('git diff --name-only HEAD~1 HEAD', { cwd: ROOT }).toString().split('\n').filter(Boolean); }
    catch (e) { console.log('ℹ️ Немає попереднього коміту для порівняння — нічого не надсилаю'); process.exit(0); }
    const set = new Set();
    for (const f of changed) {
        if (f === 'index.html') set.add(`https://${HOST}/`);
        if (f === 'collections.json') all.filter(u => u.includes('/collections/') || u.includes('/stories/')).forEach(u => set.add(u));
        const m = f.match(/^(.*)\/index\.html$/);
        if (m) [`https://${HOST}/${m[1]}`, `https://${HOST}/${m[1]}/`].forEach(u => { if (inSitemap.has(u)) set.add(u); });
    }
    urls = [...set];
}

(async () => {
    if (!urls.length) { console.log('ℹ️ Змінених сторінок немає'); return; }
    for (let i = 0; i < urls.length; i += 10000) {
        const chunk = urls.slice(i, i + 10000);
        const r = await fetch('https://api.indexnow.org/indexnow', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
            body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList: chunk })
        });
        console.log(`📨 IndexNow: надіслано ${chunk.length} адрес — відповідь ${r.status}`);
    }
})();
