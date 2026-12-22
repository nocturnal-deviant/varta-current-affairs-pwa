import { getAllFeeds } from '../lib/feeds.mjs';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  try {
    const parsedUrl = new URL(req.url || '/api/feeds', `http://${req.headers?.host || 'localhost'}`);
    const forceParam = req.query?.force ?? parsedUrl.searchParams.get('force');
    const categoryParam = req.query?.category ?? parsedUrl.searchParams.get('category') ?? 'all';
    const force = forceParam === '1' || forceParam === 'true';

    const data = await getAllFeeds({ force, category: categoryParam });
    res.setHeader('Cache-Control', force ? 'no-store' : 'public, s-maxage=300, stale-while-revalidate=600');
    res.statusCode = 200;
    res.end(JSON.stringify(data));
  } catch (err) {
    res.statusCode = 502;
    res.end(JSON.stringify({ error: 'Unable to fetch RSS feeds', detail: err.message }));
  }
}
