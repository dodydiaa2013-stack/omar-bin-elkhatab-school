'use strict';

module.exports = async function visitorCount(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Vary', 'Origin');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'method_not_allowed' });
  }

  const token = process.env.GOATCOUNTER_API_TOKEN;
  if (!token) {
    return res.status(503).json({ error: 'counter_not_configured' });
  }

  try {
    const url = new URL('https://omarschool2027.goatcounter.com/api/v0/stats/hits');
    url.searchParams.set('start', '2000-01-01T00:00:00Z');
    url.searchParams.set('include_paths', '/');
    url.searchParams.set('path_by_name', 'true');

    const upstream = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(8000)
    });

    if (!upstream.ok) {
      return res.status(502).json({ error: 'statistics_service_unavailable' });
    }

    const data = await upstream.json();
    if (!data || !Array.isArray(data.hits)) {
      return res.status(502).json({ error: 'invalid_statistics_response' });
    }

    const homepage = data.hits.find(function (hit) {
      return hit && hit.path === '/' && hit.event !== true;
    });
    const count = homepage ? Number(homepage.count) : 0;

    if (!Number.isSafeInteger(count) || count < 0) {
      return res.status(502).json({ error: 'invalid_counter_value' });
    }

    return res.status(200).json({ count: count });
  } catch (_) {
    return res.status(502).json({ error: 'statistics_service_unavailable' });
  }
};
