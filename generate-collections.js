// ШІ-автопілот добірок: щодня нова тематична добірка фільмів.
// Ключі беруться із секретів репозиторію (Settings → Secrets and variables → Actions):
//   GEMINI_API_KEY — ключ Gemini (aistudio.google.com → Get API key, починається з "AIza")
//   TMDB_KEY       — ключ TMDB (необов'язково, є запасний)
// Без GEMINI_API_KEY добірка все одно створюється: текст складається з описів фільмів TMDB.
const fs = require('fs');

const TMDB_KEY = process.env.TMDB_KEY || '04c35731a5ee918f014970082a0088b1';
const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const MAX_COLLECTIONS = 60;

// Теми чергуються по днях, щоб добірки не повторювались
const THEMES = [
    { title: 'Найкращі фантастичні фільми, які варто подивитися', ep: '/discover/movie', q: 'with_genres=878&sort_by=vote_average.desc&vote_count.gte=1500' },
    { title: 'Комедії для гарного настрою', ep: '/discover/movie', q: 'with_genres=35&sort_by=popularity.desc&vote_count.gte=500' },
    { title: 'Трилери, від яких неможливо відірватися', ep: '/discover/movie', q: 'with_genres=53&sort_by=vote_average.desc&vote_count.gte=1500' },
    { title: 'Фільми для сімейного вечора', ep: '/discover/movie', q: 'with_genres=10751&sort_by=popularity.desc&vote_count.gte=500' },
    { title: 'Найпопулярніші фільми тижня', ep: '/trending/movie/week', q: '' },
    { title: 'Жахи для сміливих', ep: '/discover/movie', q: 'with_genres=27&sort_by=popularity.desc&vote_count.gte=800' },
    { title: 'Українське кіно, яке варто побачити', ep: '/discover/movie', q: 'with_origin_country=UA&sort_by=popularity.desc&vote_count.gte=5' },
    { title: 'Найкращі детективи з несподіваною розв\'язкою', ep: '/discover/movie', q: 'with_genres=9648&sort_by=vote_average.desc&vote_count.gte=1000' },
    { title: 'Серіали, які затягують з першої серії', ep: '/discover/tv', q: 'sort_by=vote_average.desc&vote_count.gte=2000', type: 'tv' },
    { title: 'Класика кіно, яку варто знати', ep: '/discover/movie', q: 'primary_release_date.lte=1995-12-31&sort_by=vote_average.desc&vote_count.gte=3000' },
    { title: 'Найкращі мультфільми для всіх', ep: '/discover/movie', q: 'with_genres=16&sort_by=vote_average.desc&vote_count.gte=1500' },
    { title: 'Військові фільми про мужність', ep: '/discover/movie', q: 'with_genres=10752&sort_by=vote_average.desc&vote_count.gte=800' },
    { title: 'Романтичні фільми для двох', ep: '/discover/movie', q: 'with_genres=10749&sort_by=popularity.desc&vote_count.gte=800' },
    { title: 'Пригодницькі фільми для вихідних', ep: '/discover/movie', q: 'with_genres=12&sort_by=popularity.desc&vote_count.gte=1500' },
    { title: 'Найкращі кримінальні драми', ep: '/discover/movie', q: 'with_genres=80&sort_by=vote_average.desc&vote_count.gte=2000' },
    { title: 'Новинки, які вже обговорюють', ep: '/movie/now_playing', q: '' },
    { title: 'Документальні фільми, що змінюють погляд', ep: '/discover/movie', q: 'with_genres=99&sort_by=vote_average.desc&vote_count.gte=200' },
    { title: 'Найкращі серіали-детективи', ep: '/discover/tv', q: 'with_genres=9648&sort_by=vote_average.desc&vote_count.gte=500', type: 'tv' }
];
// Сезонна тема: з 10 грудня до 10 січня кожна третя добірка — новорічна
const NEW_YEAR_THEME = { id: 'new-year', title: 'Новорічні та різдвяні фільми для святкового настрою', ep: '/discover/movie', kw: ['christmas', "new year's eve"], q: 'sort_by=vote_count.desc&with_genres=10751|35|10749|16|14' };

async function tmdb(ep, q, page = 1) {
    const r = await fetch(`https://api.themoviedb.org/3${ep}?api_key=${TMDB_KEY}&language=uk-UA&page=${page}${q ? '&' + q : ''}`);
    if (!r.ok) throw new Error(`TMDB ${r.status}`);
    return r.json();
}

function shortText(t, n = 220) {
    t = String(t || '').replace(/\s+/g, ' ').trim();
    if (t.length <= n) return t;
    const cut = t.slice(0, n);
    return cut.slice(0, Math.max(cut.lastIndexOf('. ') + 1, cut.lastIndexOf(' '))).trim() + '…';
}

async function askGemini(theme, movies) {
    if (!GEMINI_KEY) return null;
    const list = movies.map((m, i) => `${i + 1}. ${m.title} (${m.year}) — ${shortText(m.overview, 300)}`).join('\n');
    const prompt = `Ти кінокритик українського кіносайту. Тема добірки: «${theme.title}».
Фільми:
${list}

Напиши українською. Поверни ЛИШЕ JSON без пояснень:
{"title": "яскравий заголовок добірки до 80 символів", "description": "вступ на 2 абзаци (абзаци розділи \\n\\n)", "blurbs": ["1–2 речення, чому варто подивитися фільм 1", "... для кожного фільму по порядку"]}
Не вигадуй фактів, яких немає в описах. Без спойлерів.`;
    try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(GEMINI_KEY)}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } })
        });
        if (!r.ok) { console.warn(`⚠️ Gemini повернув статус ${r.status} — використовую текст з TMDB`); return null; }
        const j = await r.json();
        const text = j.candidates[0].content.parts.map(p => p.text || '').join('').replace(/```json|```/gi, '').trim();
        const parsed = JSON.parse(text);
        if (!parsed.title || !parsed.description) return null;
        console.log('✅ Текст написав ШІ');
        return parsed;
    } catch (e) {
        console.warn('⚠️ Помилка Gemini:', e.message);
        return null;
    }
}


// ===== Шаблонний текст без ШІ: різні вступи для кожної теми + факти про фільми з TMDB =====
const INTROS = {
    'Найкращі фантастичні фільми, які варто подивитися': [
        'Космос, подорожі в часі, штучний інтелект і світи, яких не існує, — фантастика вміє поставити питання, над якими думаєш ще довго після фіналу.',
        'Добра фантастика — це не лише спецефекти, а ідеї. Ми відібрали стрічки, які глядачі цінують саме за сміливу уяву та сюжет.'
    ],
    'Комедії для гарного настрою': [
        'Коли хочеться просто відпочити й посміятися — ось комедії, які піднімають настрій із перших хвилин.',
        'Легкий вечір, попкорн і добрий гумор: ця добірка для тих, кому потрібна порція позитиву.'
    ],
    'Трилери, від яких неможливо відірватися': [
        'Напруга, несподівані повороти й фінали, яких не чекаєш, — у цих трилерах кожна сцена тримає в тонусі.',
        'Якщо любите, коли серце калатає до останніх титрів, — ця добірка трилерів саме для вас.'
    ],
    'Фільми для сімейного вечора': [
        'Фільми, які однаково цікаво дивитися і дітям, і дорослим: добрі історії, гумор і пригоди для всієї родини.',
        'Плануєте сімейний вечір? Ось стрічки, під які не засумує ніхто — від наймолодших до бабусь і дідусів.'
    ],
    'Жахи для сміливих': [
        'Вимикайте світло — у цій добірці фільми жахів, від яких мурашки біжать шкірою навіть у бувалих глядачів.',
        'Для тих, хто любить лякатися: атмосферні жахи, після яких захочеться залишити світло увімкненим.'
    ],
    'Українське кіно, яке варто побачити': [
        'Українське кіно сміливо розповідає власні історії. Ось стрічки, які варто побачити кожному.',
        'Сучасне українське кіно — це різні жанри й сильні історії. Зібрали фільми, які глядачі оцінили найкраще.'
    ],
    'Класика кіно, яку варто знати': [
        'Фільми, які пережили своє покоління й досі надихають режисерів. Класика, яку варто знати кожному кіноману.',
        'Ці стрічки давно стали легендами — і досі дивляться на одному диханні.'
    ]
};
const GENERIC_INTROS = [
    'Ми відібрали стрічки з найвищими оцінками глядачів — кожна з них варта вашого вечора.',
    'Не знаєте, що подивитися? Ось перевірені глядачами фільми — з коротким описом кожного, щоб легше було обрати.',
    'Добірка для тих, хто цінує якісне кіно: високі рейтинги, цікаві історії й акторські роботи, про які говорять.'
];
const MONTHS_GEN = ['січня','лютого','березня','квітня','травня','червня','липня','серпня','вересня','жовтня','листопада','грудня'];
const MONTHS_NOM = ['січень','лютий','березень','квітень','травень','червень','липень','серпень','вересень','жовтень','листопад','грудень'];

function plural(n, one, few, many) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
}

function templateText(theme, movies, dayIndex) {
    const n = movies.length;
    const isTv = movies[0] && movies[0].type === 'tv';
    const word = isTv ? plural(n, 'серіал', 'серіали', 'серіалів') : plural(n, 'фільм', 'фільми', 'фільмів');
    const now = new Date();
    const titles = [
        `${theme.title}: ${n} ${word}`,
        `Топ-${n}: ${theme.title.charAt(0).toLowerCase() + theme.title.slice(1)}`,
        `${theme.title} — добірка на ${MONTHS_NOM[now.getMonth()]} ${now.getFullYear()}`
    ];
    const title = titles[dayIndex % titles.length];

    const intros = INTROS[theme.title] || (theme.id === 'new-year'
        ? ['Святкова атмосфера, затишні вечори з рідними та віра в маленькі дива — ці фільми створюють новорічний настрій краще за гірлянди.',
           'Що подивитися на Новий рік і Різдво? Зібрали теплі й добрі історії, які хочеться переглядати щороку.']
        : GENERIC_INTROS);
    const intro = intros[dayIndex % intros.length];

    const years = movies.map(m => Number(m.year)).filter(Boolean);
    const rated = movies.filter(m => m.rating);
    const avg = rated.length ? (rated.reduce((s, m) => s + m.rating, 0) / rated.length).toFixed(1) : '';
    const best = [...rated].sort((a, b) => b.rating - a.rating)[0];
    const genres = {};
    movies.forEach(m => (m.genres || []).forEach(g => { genres[g] = (genres[g] || 0) + 1; }));
    const topGenres = Object.entries(genres).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([g]) => g.toLowerCase());
    const directors = movies.filter(m => m.director).slice(0, 3).map(m => `${m.director} («${m.title}»)`);

    const facts = [];
    if (years.length) facts.push(Math.min(...years) === Math.max(...years)
        ? `Усі ${word} у добірці — ${years[0]} року.`
        : `У добірці ${n} ${word} з ${Math.min(...years)} по ${Math.max(...years)} рік${avg ? ` із середньою оцінкою глядачів ${avg} з 10` : ''}.`);
    if (best) facts.push(`Найвище оцінений — «${best.title}» (${best.rating}).`);
    if (topGenres.length) facts.push(`Переважають жанри: ${topGenres.join(', ')}.`);
    if (directors.length >= 2) facts.push(`Серед авторів — ${directors.join(', ')}.`);

    const description = `${intro}\n\n${facts.join(' ')} Нижче — короткий опис кожного${isTv ? ' серіалу' : ' фільму'}, а дивитися можна прямо на КіноБазі. Добірку оновлено ${now.getDate()} ${MONTHS_GEN[now.getMonth()]} ${now.getFullYear()} року.`;
    return { title, description };
}

async function run() {
    let collections = [];
    try { collections = JSON.parse(fs.readFileSync('collections.json', 'utf8')); } catch (e) {}

    const dayIndex = Math.floor(Date.now() / 86400000);
    const now = new Date(), md = (now.getMonth() + 1) * 100 + now.getDate();
    const festive = md >= 1210 || md <= 110;
    let theme = THEMES[dayIndex % THEMES.length];
    if (process.env.FORCE_THEME === 'new-year' || (festive && dayIndex % 3 === 0)) theme = NEW_YEAR_THEME;
    if (theme.kw) {
        const ids = [];
        for (const k of theme.kw) {
            const r = await fetch(`https://api.themoviedb.org/3/search/keyword?api_key=${TMDB_KEY}&query=${encodeURIComponent(k)}`).then(x => x.json()).catch(() => ({}));
            const hit = (r.results || []).find(x => x.name && x.name.toLowerCase() === k);
            if (hit) ids.push(hit.id);
        }
        if (ids.length) theme = { ...theme, q: `${theme.q}&with_keywords=${ids.join('|')}` };
    }
    const type = theme.type || 'movie';
    console.log(`🎬 Тема: ${theme.title}`);

    // Фільми, які вже були в останніх добірках, не повторюємо
    const recent = new Set(collections.slice(0, 15).flatMap(c => (c.movies || []).map(m => m.id)));
    let pool = [];
    for (let page = 1; page <= 3 && pool.length < 30; page++) {
        const d = await tmdb(theme.ep, theme.q, page);
        pool.push(...(d.results || []).filter(m => m.poster_path && m.overview && !recent.has(m.id)));
    }
    if (pool.length < 5) throw new Error('Замало фільмів для добірки');
    // Беремо 6 з перших 20, щоб добірки однієї теми відрізнялись
    pool = pool.slice(0, 20).sort(() => Math.random() - 0.5).slice(0, 6);
    // Деталі кожного фільму з TMDB: режисер, актори, тривалість, жанри, слоган
    const movies = [];
    for (const m of pool) {
        let d = {};
        try { d = await tmdb(`/${type}/${m.id}`, 'append_to_response=credits'); } catch (e) {}
        const crew = (d.credits && d.credits.crew) || [];
        const director = type === 'tv'
            ? ((d.created_by || []).map(c => c.name).slice(0, 2).join(', '))
            : ((crew.find(c => c.job === 'Director') || {}).name || '');
        movies.push({
            id: m.id, type, title: m.title || m.name,
            year: (m.release_date || m.first_air_date || '').slice(0, 4),
            overview: d.overview || m.overview,
            tagline: d.tagline || '',
            rating: m.vote_average ? Number(m.vote_average.toFixed(1)) : 0,
            votes: m.vote_count || 0,
            runtime: type === 'tv' ? ((d.episode_run_time || [])[0] || 0) : (d.runtime || 0),
            seasons: type === 'tv' ? (d.number_of_seasons || 0) : 0,
            genres: (d.genres || []).map(g => g.name).slice(0, 3),
            director,
            cast: ((d.credits && d.credits.cast) || []).slice(0, 3).map(c => c.name),
            poster: `https://image.tmdb.org/t/p/w500${m.poster_path}`,
            backdrop: m.backdrop_path || ''
        });
    }

    const ai = await askGemini(theme, movies);
    const tpl = ai ? null : templateText(theme, movies, dayIndex);
    const title = ai ? String(ai.title).slice(0, 120) : tpl.title;
    const description = ai ? String(ai.description) : tpl.description;

    const newCollection = {
        id: Date.now(),
        date: new Date().toISOString().split('T')[0],
        title, description, theme: theme.title, ai: !!ai,
        movies: movies.map((m, i) => ({
            id: m.id, type: m.type, title: m.title, year: m.year, poster: m.poster, backdrop: m.backdrop,
            rating: m.rating, runtime: m.runtime, seasons: m.seasons, genres: m.genres, director: m.director, cast: m.cast, tagline: m.tagline,
            blurb: (ai && Array.isArray(ai.blurbs) && ai.blurbs[i]) ? String(ai.blurbs[i]) : shortText(m.overview, 320)
        }))
    };

    collections.unshift(newCollection);
    collections = collections.slice(0, MAX_COLLECTIONS);
    fs.writeFileSync('collections.json', JSON.stringify(collections, null, 2));
    console.log(`💾 Додано добірку «${title}» (${movies.length} фільмів${ai ? ', текст ШІ' : ', текст з TMDB'})`);
}

run().catch(e => { console.error('❌', e.message); process.exit(1); });
