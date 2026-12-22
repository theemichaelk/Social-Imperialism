/**
 * Public Podcast RSS 2.0 + iTunes XML feed & MP3 audio streaming routes.
 * Mounted at /api/podcasts in apps/api/src/server.js.
 */
const fs = require('fs');
const path = require('path');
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

router.get('/:showId/feed.xml', async (req, res) => {
  try {
    const found = await findShowAndEpisodesByShowId(req.params.showId);
    if (!found) {
      return res.status(404).type('text/plain').send('Podcast show not found');
    }
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.headers['x-forwarded-host'] || req.get('host');
    const inferredBase = host ? `${proto}://${host}` : found.show.publicBaseUrl;
    const xml = generatePodcastRssXml(found.show, found.episodes, {
      publicBaseUrl: found.show.publicBaseUrl || inferredBase,
    });
    res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=120');
    return res.send(xml);
  } catch (err) {
    return res.status(500).type('text/plain').send('Failed to generate podcast RSS feed');
  }
});

router.get('/:showId/episodes/:episodeId/audio.mp3', async (req, res) => {
  try {
    const found = await findShowAndEpisodesByShowId(req.params.showId);
    if (!found) return res.status(404).send('Podcast show not found');

    const ep = found.episodes.find((e) => e.id === req.params.episodeId);
    if (!ep || !isEpisodePubliclyLive(ep)) {
      return res.status(404).send('Episode not found or not yet published');
    }

    if (ep.publicAudioUrl && /^https:\/\//i.test(ep.publicAudioUrl)) {
      return res.redirect(302, ep.publicAudioUrl);
    }

    const mediaDir = resolvePodcastMediaDir();
    if (!ep.audioPath || !isPathInsideDir(ep.audioPath, mediaDir) || !fs.existsSync(ep.audioPath)) {
      return res.status(404).send('Episode audio file unavailable');
    }

    const stat = fs.statSync(ep.audioPath);
    const total = stat.size;
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader("Content-Disposition", "inline; filename=" + JSON.stringify(path.basename(ep.audioPath)));
    const rangeHeader = req.headers.range;
    if (rangeHeader && /^bytes=\d*-\d*$/i.test(rangeHeader)) {
      const [startStr, endStr] = rangeHeader.replace(/^bytes=/i, '').split('-');
      const start = startStr ? parseInt(startStr, 10) : 0;
      const end = endStr ? Math.min(parseInt(endStr, 10), total - 1) : total - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
        res.setHeader('Content-Range', 'bytes */' + total);
        return res.status(416).end();
      }
      res.status(206);
      res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + total);
      res.setHeader('Content-Length', end - start + 1);
      return fs.createReadStream(ep.audioPath, { start, end }).pipe(res);
    }
    res.setHeader('Content-Length', total);
    return fs.createReadStream(ep.audioPath).pipe(res);
  } catch (err) {
    return res.status(500).send('Failed to stream episode audio');
  }
});

module.exports = router;
