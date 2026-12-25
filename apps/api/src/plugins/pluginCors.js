function isExtensionOrigin(origin) {
  if (!origin) return true;
  return /^(chrome-extension|moz-extension|safari-web-extension):\/\//i.test(origin)
    || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
    || /^https:\/\/([a-z0-9-]+\.)*socialimperialism\.com$/i.test(origin);
}

function pluginCors(req, res, next) {
  const origin = req.headers.origin;
  if (origin && isExtensionOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  } else if (!origin) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-SI-API-Key, X-Project-Id, X-SI-Webhook-Secret, X-SI-Signature');
  res.setHeader('Access-Control-Max-Age', '600');
  if (req.method === 'OPTIONS') return res.status(204).end();
  return next();
}

module.exports = { pluginCors, isExtensionOrigin };
