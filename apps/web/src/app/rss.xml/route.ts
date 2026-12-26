import { RSS_FEED_HEADERS, renderFeedXml } from '@/lib/rssFeed';

export const dynamic = 'force-static';

export async function GET() {
  return new Response(renderFeedXml('/rss.xml'), {
    headers: RSS_FEED_HEADERS,
  });
}
