const PUBLIC_PATHS = new Set([
  '/', '/login', '/subscribe', '/setup-account', '/forgot-password', '/reset-password',
  '/founder', '/about', '/contact', '/privacy', '/terms', '/account-deletion', '/delete-account', '/download', '/blog',
  '/oauth/callback', '/billing/success', '/billing/cancel',
  '/videos', '/author/michael-k', '/rss', '/llms.txt', '/llms-full.txt',
  '/sitemap.html', '/sitemap.xml', '/feed.xml', '/rss.xml',
]);

/** Marketing and auth routes that must render verification tags in the first HTML. */
export function isPublicPath(pathname: string) {
  const normalized = (pathname || '/').replace(/\/+$/, '') || '/';
  if (PUBLIC_PATHS.has(normalized)) return true;
  if (normalized.startsWith('/blog/')) return true;
  if (normalized.startsWith('/author/')) return true;
  if (normalized.startsWith('/review/') || normalized.startsWith('/bio/')) return true;
  return false;
}
