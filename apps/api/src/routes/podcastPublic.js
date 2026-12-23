/**
 * Public multi-platform Podcast RSS 2.0 feed & MP3 audio streaming routes.
 * Serves Apple Podcasts, Spotify, Amazon Music, YouTube, Deezer, iHeartRadio,
 * Pocket Casts, TuneIn and other directories. Supports GET and HEAD (directories
 * validate feeds and enclosures with HEAD) plus RFC 7233 byte ranges.
 * Mounted at /api/podcasts in apps/api/src/server.js.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { prisma } = require('@si/db');
const { createPrismaStore } = require('@si/core');

const {
  getShow,
  listEpisodes,
  generatePodcastRssXml,
  isEpisodePubliclyLive,
  resolvePodcastMediaDir,
  isPathInsideDir,
} = require('../../../desktop/services/rssPodcastAutomation');

const router = express.Router();

async function findShowAndEpisodesByShowId(showId) {
  const cleanId = String(showId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanId) return null;

  const projects = await prisma.project.findMany({
    select: { id: true },
    take: 50,
    orderBy: { createdAt: 'desc' },
  });

  for (const proj of projects) {
    try {
      const store = await createPrismaStore(proj.id);
      const show = getShow(store);
      if (show.id === cleanId) {
        return { show, episodes: listEpisodes(store), projectId: proj.id };
      }
    } catch {
      /* continue */
    }
  }
  return null;
}

function weakEtag(parts) {
  return 'W/"' + crypto.createHash('sha1').update(parts.join('|')).digest('hex').slice(0, 27) + '"';
}

function ifNoneMatchSatisfied(req, etag) {
  const header = req.headers['if-none-match'];
  if (!header) return false;
  return String(header).split(',').map((s) => s.trim()).some((t) => t === etag || t === '*');
}

function sendFeed(req, res, xml) {
  const body = Buffer.from(xml, 'utf8');
  const etag = weakEtag([xml]);
  res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=120');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('ETag', etag);
  res.setHeader('Last-Modified', new Date().toUTCString());
  res.setHeader('Content-Length', body.length);
  if (ifNoneMatchSatisfied(req, etag)) return res.status(304).end();
  if (req.method === 'HEAD') return res.status(200).end();
  return res.status(200).send(body);
}

async function handleFeed(req, res) {
  try {
    const found = await findShowAndEpisodesByShowId(req.params.showId);
    if (!found) {
      return res.status(404).type('text/plain').send(req.method === 'HEAD' ? undefined : 'Podcast show not found');
    }
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.headers['x-forwarded-host'] || req.get('host');
    const inferredBase = host ? proto + '://' + host : found.show.publicBaseUrl;
    const xml = generatePodcastRssXml(found.show, found.episodes, {
      publicBaseUrl: found.show.publicBaseUrl || inferredBase,
    });
    return sendFeed(req, res, xml);
  } catch (err) {
    return res.status(500).type('text/plain').send(req.method === 'HEAD' ? undefined : 'Failed to generate podcast RSS feed');
  }
}

function parseRange(rangeHeader, total) {
  if (!rangeHeader || !/^bytes=\d*-\d*$/i.test(rangeHeader)) return null;
  const parts = rangeHeader.replace(/^bytes=/i, '').split('-');
  const startStr = parts[0];
  const endStr = parts[1];
  let start;
  let end;
  if (!startStr && endStr) {
    // suffix range: bytes=-N
    const suffix = parseInt(endStr, 10);
    if (!suffix) return { invalid: true };
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = startStr ? parseInt(startStr, 10) : 0;
    end = endStr ? Math.min(parseInt(endStr, 10), total - 1) : total - 1;
  }
  if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) return { invalid: true };
  return { start, end };
}

async function handleAudio(req, res) {
  const isHead = req.method === 'HEAD';
  const notFound = (msg) => (isHead ? res.status(404).end() : res.status(404).send(msg));
  try {
    const found = await findShowAndEpisodesByShowId(req.params.showId);
    if (!found) return notFound('Podcast show not found');

    const ep = found.episodes.find((e) => e.id === req.params.episodeId);
    if (!ep || !isEpisodePubliclyLive(ep)) {
      return notFound('Episode not found or not yet published');
    }

    if (ep.publicAudioUrl && /^https:\/\//i.test(ep.publicAudioUrl)) {
      return res.redirect(302, ep.publicAudioUrl);
    }

    const mediaDir = resolvePodcastMediaDir();
    if (!ep.audioPath || !isPathInsideDir(ep.audioPath, mediaDir) || !fs.existsSync(ep.audioPath)) {
      return notFound('Episode audio file unavailable');
    }

    const stat = fs.statSync(ep.audioPath);
    const total = stat.size;
    const etag = weakEtag([ep.audioPath, String(total), String(stat.mtimeMs)]);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('ETag', etag);
    res.setHeader('Last-Modified', stat.mtime.toUTCString());
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Content-Disposition', 'inline; filename=' + JSON.stringify(path.basename(ep.audioPath)));

    const range = parseRange(req.headers.range, total);
    // If-Range: only honor Range when the validator matches.
    const ifRange = req.headers['if-range'];
    const honorRange = range && (!ifRange || ifRange === etag || ifRange === stat.mtime.toUTCString());

    if (!honorRange && ifNoneMatchSatisfied(req, etag)) return res.status(304).end();

    if (honorRange) {
      if (range.invalid) {
        res.setHeader('Content-Range', 'bytes */' + total);
        return res.status(416).end();
      }
      res.status(206);
      res.setHeader('Content-Range', 'bytes ' + range.start + '-' + range.end + '/' + total);
      res.setHeader('Content-Length', range.end - range.start + 1);
      if (isHead) return res.end();
      return fs.createReadStream(ep.audioPath, { start: range.start, end: range.end }).pipe(res);
    }

    res.setHeader('Content-Length', total);
    if (isHead) return res.status(200).end();
    return fs.createReadStream(ep.audioPath).pipe(res);
  } catch (err) {
    return isHead ? res.status(500).end() : res.status(500).send('Failed to stream episode audio');
  }
}

router.get('/:showId/feed.xml', handleFeed);
router.head('/:showId/feed.xml', handleFeed);
router.get('/:showId/episodes/:episodeId/audio.mp3', handleAudio);
router.head('/:showId/episodes/:episodeId/audio.mp3', handleAudio);

module.exports = router;
module.exports.findShowAndEpisodesByShowId = findShowAndEpisodesByShowId;
module.exports.parseRange = parseRange;
