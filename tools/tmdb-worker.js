// Cloudflare Worker для TMDB, який сам підставляє ключ (ключ не видно на сайті).
//
// Як увімкнути:
// 1. Cloudflare → Workers → crimson-star-e3d4 → Edit code → вставити цей код → Deploy.
// 2. Settings → Variables → додати Secret з назвою TMDB_KEY і вашим ключем TMDB.
// 3. В адмінці сайту поставити галочку «Ключ TMDB підставляє Cloudflare Worker» і зберегти.
// 4. Перевірити, що сайт працює, після чого ключі з Firestore (колекція apiKeys) можна видалити.
//
// Worker приймає лише запити з вашого сайту і лише до /3/... TMDB.
const ALLOWED_ORIGINS = ['https://kinobaza.site', 'https://www.kinobaza.site', 'https://blazhilinvladislav33-debug.github.io'];

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin'
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors });

    const url = new URL(request.url);
    if (!url.pathname.startsWith('/3/')) return new Response('Not found', { status: 404, headers: cors });

    const target = new URL('https://api.themoviedb.org' + url.pathname);
    url.searchParams.forEach((v, k) => { if (k !== 'api_key') target.searchParams.set(k, v); });
    target.searchParams.set('api_key', env.TMDB_KEY);

    const res = await fetch(target.toString(), { cf: { cacheTtl: 3600, cacheEverything: true } });
    const body = await res.text();
    return new Response(body, {
      status: res.status,
      headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }
    });
  }
};
