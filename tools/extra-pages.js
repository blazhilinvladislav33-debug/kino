// Додаткові SEO-сторінки: «Схожі на…», найкращі фільми за роками, кіно за країнами, сезони серіалів.
// Це звичайні статичні сторінки з текстом — Google індексує їх без JavaScript.
const fs = require('fs');
const path = require('path');
const { esc, shell, fmtDate } = require('./page-shell.js');

const SITE_URL = 'https://kinobaza.site';
const IMG = 'https://image.tmdb.org/t/p/';

const SIMILAR_MOVIES = 600; // для скількох найвідоміших фільмів робити «Схожі на…»
const SIMILAR_TV = 150;
const SEASON_SHOWS = 150;   // для скількох серіалів робити сторінки сезонів
const YEAR_FROM = 2000;

const COUNTRIES = [
    { code: 'UA', slug: 'ukrainian', adj: 'Українські' }, { code: 'KR', slug: 'korean', adj: 'Корейські' },
    { code: 'JP', slug: 'japanese', adj: 'Японські' }, { code: 'TR', slug: 'turkish', adj: 'Турецькі' },
    { code: 'US', slug: 'american', adj: 'Американські' }, { code: 'GB', slug: 'british', adj: 'Британські' },
    { code: 'FR', slug: 'french', adj: 'Французькі' }, { code: 'ES', slug: 'spanish', adj: 'Іспанські' },
    { code: 'DE', slug: 'german', adj: 'Німецькі' }, { code: 'IT', slug: 'italian', adj: 'Італійські' },
    { code: 'IN', slug: 'indian', adj: 'Індійські' }, { code: 'PL', slug: 'polish', adj: 'Польські' }
];

function shortText(t, n = 240) {
    t = String(t || '').replace(/\s+/g, ' ').trim();
    if (t.length <= n) return t;
    const cut = t.slice(0, n);
    return cut.slice(0, cut.lastIndexOf(' ')).trim() + '…';
}

async function runPool(tasks, n = 8) {
    let i = 0;
    await Promise.all(Array.from({ length: n }, async () => {
        while (i < tasks.length) { const t = tasks[i++]; try { await t(); } catch (e) {} }
    }));
}

function rowsHtml(items) {
    return `<ul class="rows">${items.map((it, i) => `<li>
${it.poster ? `<a href="${esc(it.path)}"><img src="${IMG}w185${esc(it.poster)}" alt="${esc(it.title)}" loading="lazy"></a>` : ''}
<div><h3>${i + 1}. <a href="${esc(it.path)}">${esc(it.title)}</a>${it.year ? ` <span class="meta">(${esc(it.year)})</span>` : ''}</h3>
<div class="meta">${it.rating ? `★ ${Number(it.rating).toFixed(1)}` : ''}${it.votes ? ` · ${it.votes} оцінок` : ''}</div>
${it.overview ? `<p>${esc(shortText(it.overview))}</p>` : ''}</div></li>`).join('')}</ul>`;
}

function itemListLd(name, url, items) {
    return { '@context': 'https://schema.org', '@type': 'ItemList', name, url,
        itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE_URL + it.path, name: it.title })) };
}

function crumbs(parts) {
    return `<div class="crumbs">${parts.map(p => `<a href="${esc(p.path)}">${esc(p.name)}</a>`).join(' › ')} ›</div>`;
}

/**
 * ctx: { fetchTMDB(endpoint, page, extra), mkItem(m, type), moviePath, slugify, GENRE_BY_ID }
 * all: масив фільмів/серіалів, для яких уже є сторінки. Нові фільми зі списків додаються в нього.
 * Повертає { pages: [{ path, html, priority }] }.
 */
async function buildExtraPages(all, ctx) {
    const byKey = new Map(all.map(it => [`${it.type}:${it.id}`, it]));
    const use = (m, type) => {
        const k = `${type}:${m.id}`;
        if (!byKey.has(k)) {
            const it = ctx.mkItem(m, type);
            if (!it) return null;
            byKey.set(k, it); all.push(it);
        }
        return byKey.get(k);
    };
    const pages = [];
    const thisYear = new Date().getFullYear();

    // ---------- Найкращі фільми за роками
    const yearPaths = {};
    await runPool(Array.from({ length: thisYear - YEAR_FROM + 1 }, (_, k) => async () => {
        const y = thisYear - k;
        const list = [];
        for (const page of [1, 2]) {
            const d = await ctx.fetchTMDB('/discover/movie', page, `&primary_release_year=${y}&sort_by=vote_count.desc&vote_count.gte=20`);
            (d.results || []).forEach(m => { if (m.poster_path && m.overview) { const it = use(m, 'movie'); if (it) list.push(it); } });
        }
        if (list.length < 10) return;
        list.sort((a, b) => (b.rating * Math.log10(b.votes + 10)) - (a.rating * Math.log10(a.votes + 10)));
        const top = list.slice(0, 30);
        const p = `/year/${y}/`;
        yearPaths[y] = p;
        pages.push({ path: p, priority: '0.7', year: y, top });
    }), 4);
    const years = Object.keys(yearPaths).map(Number).sort((a, b) => b - a);
    pages.filter(p => p.year).forEach(p => {
        const y = p.year, title = `Найкращі фільми ${y} року`;
        const desc = `${title}: ${p.top.length} фільмів з найвищими оцінками глядачів — ${p.top.slice(0, 3).map(t => t.title).join(', ')} та інші. Дивіться онлайн українською.`;
        const body = `${crumbs([{ name: 'КіноБаза', path: '/' }, { name: 'Фільми за роками', path: `/year/${years[0]}/` }])}
<h1>${esc(title)}</h1>
<p class="lead">Рейтинг найкращих фільмів ${y} року за оцінками глядачів TMDB. Враховуємо і середню оцінку, і кількість голосів, щоб угорі були справді улюблені глядачами стрічки.</p>
<div class="tags">${years.map(yy => `<a href="/year/${yy}/"${yy === y ? ' style="border-color:#e50914;color:#fff"' : ''}>${yy}</a>`).join('')}</div>
${rowsHtml(p.top)}`;
        p.html = shell({ title: `${title} — топ-${p.top.length} | КіноБаза`, desc, url: SITE_URL + p.path, image: p.top[0].backdrop ? `${IMG}w1280${p.top[0].backdrop}` : '', body, ld: itemListLd(title, SITE_URL + p.path, p.top) });
    });

    // ---------- Кіно за країнами
    const countryPages = [];
    await runPool(COUNTRIES.flatMap(c => ['movie', 'tv'].map(type => async () => {
        const list = [];
        for (const page of [1, 2]) {
            const d = await ctx.fetchTMDB(`/discover/${type}`, page, `&with_origin_country=${c.code}&sort_by=vote_count.desc`);
            (d.results || []).forEach(m => { if (m.poster_path) { const it = use(m, type); if (it) list.push(it); } });
        }
        if (list.length < 8) return;
        countryPages.push({ c, type, top: list.slice(0, 30), path: `/country/${c.slug}-${type === 'tv' ? 'series' : 'movies'}/` });
    })), 4);
    countryPages.forEach(p => {
        const what = p.type === 'tv' ? 'серіали' : 'фільми';
        const title = `${p.c.adj} ${what}`;
        const desc = `${title} онлайн українською: ${p.top.slice(0, 3).map(t => t.title).join(', ')} та ще ${p.top.length - 3} найпопулярніших.`;
        const body = `${crumbs([{ name: 'КіноБаза', path: '/' }, { name: 'Кіно за країнами', path: '/country/ukrainian-movies/' }])}
<h1>${esc(title)}</h1>
<p class="lead">Найпопулярніші ${p.c.adj.toLowerCase()} ${what} за кількістю оцінок глядачів.</p>
<div class="tags">${countryPages.filter(x => x.type === p.type).map(x => `<a href="${x.path}">${esc(x.c.adj)}</a>`).join('')}
${countryPages.filter(x => x.c === p.c && x !== p).map(x => `<a href="${x.path}">${esc(x.c.adj)} ${x.type === 'tv' ? 'серіали' : 'фільми'}</a>`).join('')}</div>
${rowsHtml(p.top)}`;
        pages.push({ path: p.path, priority: '0.7', html: shell({ title: `${title} — дивитись онлайн | КіноБаза`, desc, url: SITE_URL + p.path, image: p.top[0].backdrop ? `${IMG}w1280${p.top[0].backdrop}` : '', body, ld: itemListLd(title, SITE_URL + p.path, p.top) }) });
    });

    // ---------- «Схожі на…»
    const base = [...byKey.values()];
    const targets = [
        ...base.filter(it => it.type === 'movie').sort((a, b) => b.votes - a.votes).slice(0, SIMILAR_MOVIES),
        ...base.filter(it => it.type === 'tv').sort((a, b) => b.votes - a.votes).slice(0, SIMILAR_TV)
    ];
    await runPool(targets.map(it => async () => {
        const d = await ctx.fetchTMDB(`/${it.type}/${it.id}/recommendations`, 1);
        const list = (d.results || []).filter(m => m.poster_path && m.overview && (m.media_type || it.type) === it.type).slice(0, 15).map(m => use(m, it.type)).filter(Boolean);
        if (list.length < 6) return;
        const isTv = it.type === 'tv';
        const p = `/similar/${isTv ? 'tv-' : ''}${it.id}-${ctx.slugify(it.title) || it.id}/`;
        it.similarPath = p;
        const what = isTv ? 'Серіали' : 'Фільми';
        const title = `${what}, схожі на «${it.title}»`;
        const genres = (it.genres || []).map(g => ctx.GENRE_BY_ID[g]).filter(Boolean);
        const desc = `Що подивитися, якщо сподобався «${it.title}»${it.year ? ` (${it.year})` : ''}: ${list.slice(0, 3).map(x => x.title).join(', ')} та ще ${list.length - 3} схожих ${isTv ? 'серіалів' : 'фільмів'}.`;
        const body = `${crumbs([{ name: 'КіноБаза', path: '/' }, { name: it.title, path: it.path }])}
<h1>${esc(title)}</h1>
<p class="lead">Сподобався «${esc(it.title)}»${it.year ? ` (${esc(it.year)})` : ''}${genres.length ? ` — ${esc(genres.map(g => g.name.toLowerCase()).join(', '))}` : ''}? Ось ${list.length} ${isTv ? 'серіалів' : 'фільмів'} з подібною атмосферою, темою чи настроєм — їх найчастіше дивляться й обирають ті самі глядачі.</p>
<a class="btn" href="${esc(it.path)}">▶ Дивитися «${esc(it.title)}»</a>
${genres.length ? `<div class="tags">${genres.map(g => `<a href="/category/${g.slug}">${esc(g.name)}</a>`).join('')}</div>` : ''}
${rowsHtml(list)}`;
        pages.push({ path: p, priority: '0.6', html: shell({ title: `${title}: ${list.length} ${isTv ? 'серіалів' : 'фільмів'} | КіноБаза`, desc, url: SITE_URL + p, image: it.backdrop ? `${IMG}w1280${it.backdrop}` : '', body, ld: itemListLd(title, SITE_URL + p, list) }) });
    }), 8);

    // ---------- Сезони серіалів
    const shows = base.filter(it => it.type === 'tv').sort((a, b) => b.votes - a.votes).slice(0, SEASON_SHOWS);
    await runPool(shows.map(show => async () => {
        const d = await ctx.fetchTMDB(`/tv/${show.id}`, 0);
        const seasons = (d.seasons || []).filter(s => s.season_number > 0 && s.episode_count > 0).slice(0, 20);
        if (!seasons.length) return;
        show.seasons = seasons.map(s => ({ n: s.season_number, path: `${show.path}/season/${s.season_number}/` }));
        for (const s of seasons) {
            const sd = await ctx.fetchTMDB(`/tv/${show.id}/season/${s.season_number}`, 0);
            const eps = sd.episodes || [];
            if (!eps.length) continue;
            const year = (s.air_date || '').slice(0, 4);
            const title = `«${show.title}» — ${s.season_number} сезон${year ? ` (${year})` : ''}`;
            const p = `${show.path}/season/${s.season_number}/`;
            const desc = `${show.title}, ${s.season_number} сезон: ${eps.length} серій${year ? `, ${year} рік` : ''}. Список серій з описами та датами виходу. Дивіться онлайн українською.`;
            const body = `${crumbs([{ name: 'КіноБаза', path: '/' }, { name: 'Серіали', path: '/category/tv' }, { name: show.title, path: show.path }])}
<h1>${esc(title)}</h1>
<p class="lead">${esc(sd.overview || s.overview || show.overview || '')}</p>
<a class="btn" href="${esc(show.path)}">▶ Дивитися «${esc(show.title)}»</a>
<div class="tags">${seasons.map(x => `<a href="${show.path}/season/${x.season_number}/"${x.season_number === s.season_number ? ' style="border-color:#e50914;color:#fff"' : ''}>${x.season_number} сезон</a>`).join('')}</div>
<h2>Серії ${s.season_number} сезону</h2>
<ul class="rows">${eps.map(e => `<li><div><h3>${e.episode_number}. ${esc(e.name || `Серія ${e.episode_number}`)}</h3>
<div class="meta">${e.air_date ? esc(fmtDate(e.air_date)) : ''}${e.runtime ? ` · ${e.runtime} хв` : ''}${e.vote_average ? ` · ★ ${Number(e.vote_average).toFixed(1)}` : ''}</div>
${e.overview ? `<p>${esc(shortText(e.overview, 400))}</p>` : ''}</div></li>`).join('')}</ul>
${show.similarPath ? `<p><a href="${show.similarPath}">Серіали, схожі на «${esc(show.title)}» →</a></p>` : ''}`;
            const ld = { '@context': 'https://schema.org', '@type': 'TVSeason', name: title, seasonNumber: s.season_number, numberOfEpisodes: eps.length,
                partOfSeries: { '@type': 'TVSeries', name: show.title, url: SITE_URL + show.path },
                episode: eps.map(e => ({ '@type': 'TVEpisode', episodeNumber: e.episode_number, name: e.name, datePublished: e.air_date || undefined })) };
            pages.push({ path: p, priority: '0.6', html: shell({ title: `${title} — усі серії | КіноБаза`, desc, url: SITE_URL + p, image: show.backdrop ? `${IMG}w1280${show.backdrop}` : '', body, ld }) });
        }
    }), 6);

    // ---------- 🎄 Новорічні та різдвяні фільми (постійна сезонна сторінка /new-year/)
    try {
        const kwIds = [];
        for (const q of ['christmas', 'new year\'s eve', 'santa claus']) {
            const d = await ctx.fetchTMDB('/search/keyword', 0, `&query=${encodeURIComponent(q)}`);
            const k = (d.results || []).find(x => x.name && x.name.toLowerCase() === q.replace(/\\/g, ''));
            if (k) kwIds.push(k.id);
        }
        if (kwIds.length) {
            const list = [];
            for (const page of [1, 2, 3]) {
                const d = await ctx.fetchTMDB('/discover/movie', page, `&with_keywords=${kwIds.join('|')}&with_genres=10751|35|10749|16|14&sort_by=vote_count.desc`);
                (d.results || []).forEach(m => { if (m.poster_path && m.overview) { const it = use(m, 'movie'); if (it) list.push(it); } });
            }
            const top = list.slice(0, 40);
            if (top.length >= 10) {
                const title = 'Новорічні та різдвяні фільми';
                const desc = `${top.length} найкращих новорічних і різдвяних фільмів для святкового настрою: ${top.slice(0, 4).map(t => t.title).join(', ')} та інші. Дивіться онлайн українською.`;
                const families = top.filter(t => (t.genres || []).some(g => g === 10751 || g === 16));
                const body = `${crumbs([{ name: 'КіноБаза', path: '/' }, { name: 'Добірки', path: '/collections/' }])}
<h1>🎄 ${esc(title)}</h1>
<p class="lead">Найулюбленіші фільми для новорічних і різдвяних вечорів — від сімейної класики до романтичних комедій. Список складено за оцінками глядачів і оновлюється щороку.</p>
${families.length ? `<h2>Для всієї родини</h2><div class="cards">${families.slice(0, 12).map(t => `<a href="${esc(t.path)}"><img src="${IMG}w342${esc(t.poster)}" alt="${esc(t.title)}" loading="lazy"><b>${esc(t.title)}</b><small>${esc(t.year || '')}</small></a>`).join('')}</div>` : ''}
<h2>Усі новорічні фільми</h2>
${rowsHtml(top)}`;
                pages.push({ path: '/new-year/', priority: '0.8', html: shell({ title: `${title} — топ-${top.length} для святкового настрою | КіноБаза`, desc, url: SITE_URL + '/new-year/', image: top[0].backdrop ? `${IMG}w1280${top[0].backdrop}` : '', body, ld: itemListLd(title, SITE_URL + '/new-year/', top) }) });
            }
        }
    } catch (e) { console.warn('new-year:', e.message); }

    // Посилання з фільмів на сторінки років
    [...byKey.values()].forEach(it => { if (it.type === 'movie' && yearPaths[it.year]) it.yearPath = yearPaths[it.year]; });
    return { pages };
}

function writeExtraPages(pages, rootDir) {
    ['similar', 'year', 'country', 'new-year'].forEach(d => fs.rmSync(path.join(rootDir, d), { recursive: true, force: true }));
    pages.forEach(p => {
        if (!p.html) return;
        const dir = path.join(rootDir, p.path);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'index.html'), p.html);
    });
}

module.exports = { buildExtraPages, writeExtraPages, COUNTRIES };
