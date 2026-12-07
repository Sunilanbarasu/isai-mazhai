const ALLOWED_ENTITIES = new Set(['song', 'album', 'musicArtist']);

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed. Use GET.' });
    return;
  }

  const query = req.query || {};
  const rawTerm = Array.isArray(query.term) ? query.term[0] : query.term;
  const term = String(rawTerm || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (term.length < 2) {
    res.status(400).json({ error: 'Query parameter "term" must be at least 2 characters.' });
    return;
  }

  const rawCountry = Array.isArray(query.country) ? query.country[0] : query.country;
  const country = /^[a-z]{2}$/i.test(String(rawCountry || '')) ? String(rawCountry).toUpperCase() : 'IN';

  const rawEntity = Array.isArray(query.entity) ? query.entity[0] : query.entity;
  const entity = ALLOWED_ENTITIES.has(String(rawEntity || '')) ? String(rawEntity) : 'song';

  const rawLimit = Array.isArray(query.limit) ? query.limit[0] : query.limit;
  const parsedLimit = Number.parseInt(String(rawLimit || '8'), 10);
  const limit = Number.isFinite(parsedLimit) ? Math.min(10, Math.max(1, parsedLimit)) : 8;

  const upstreamParams = new URLSearchParams({
    term,
    media: 'music',
    country,
    entity,
    limit: String(limit)
  });

  try {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timeout = controller ? setTimeout(() => controller.abort(), 8000) : null;
    let upstreamRes;
    try {
      upstreamRes = await fetch(`https://itunes.apple.com/search?${upstreamParams.toString()}`, {
        headers: { Accept: 'application/json' },
        ...(controller ? { signal: controller.signal } : {})
      });
    } finally {
      if (timeout) clearTimeout(timeout);
    }

    if (!upstreamRes.ok) {
      const code = upstreamRes.status >= 400 && upstreamRes.status < 600 ? upstreamRes.status : 502;
      res.status(code).json({ error: `iTunes upstream error (${upstreamRes.status}).` });
      return;
    }

    const payload = await upstreamRes.json();
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    res.status(200).json(payload);
  } catch (err) {
    const isTimeout = err?.name === 'AbortError';
    res.status(isTimeout ? 504 : 502).json({
      error: isTimeout ? 'iTunes search timed out.' : 'Unable to reach iTunes search service.'
    });
  }
}
