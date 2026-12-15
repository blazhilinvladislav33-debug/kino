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

fs.rmSync(OUT, { recursive: true, force: true });
copyDir(ROOT, OUT);
const assetsDir = path.join(OUT, 'assets');
fs.mkdirSync(assetsDir, { recursive: true });

const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const { html, made } = splitHtml(src, assetsDir);
fs.writeFileSync(path.join(OUT, 'index.html'), html);
console.log(`✅ _site зібрано: index.html ${Math.round(src.length / 1024)} КБ → ${Math.round(html.length / 1024)} КБ, винесено блоків: ${made}`);

module.exports = { splitHtml };
