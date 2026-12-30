/**
 * Video Lab steps 2–17 and the shared export finish used by the original render route.
 * Studio auth is applied by the parent mount.
 */
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { prisma } = require('@si/db');
const { resolveActiveProject } = require('../projectEnsure');
const { safeJsonParse, searchStockMedia } = require('@si/core/src/imperialSuiteEngine');
const { ensureBrandDna, hydrateDna } = require('@si/core/src/imperialBrandLayoutEngine');
const {
  buildTranscriptFromScript,
  autoMatchBrollFromTranscript,
  renderStudioMp4,
  generateUrlToVideoScripts,
} = require('@si/core/src/imperialVideoLabEngine');
const { geminiGenerateText } = require('@si/core/src/imperialGeminiEngine');
const { generateComposerAssist } = require('@si/core/src/imperialSuiteEngine');
const { dispatchWebhookEvent } = require('@si/core/src/imperialWebhooksEngine');
const {
  copyRenderToOrgStorage,
  extensionForMime,
  sendStorageUnavailableIfApplicable,
} = require('../storage/renderCopy');
const { refreshMediaUrl } = require('../storage/links');
const videoContract = require('@si/core/src/videoProjectContract');
const {
  planTab1StudioProduction,
  planAnimatedDocProduction,
  planMotionExplainerScenes,
  resolveGenrePreset,
  resolveFormatPreset,
  getConnectedVideoEnginesSummary,
  formatWhiteLabelVoiceEngine,
  formatWhiteLabelAiEngine,
} = require('@si/core/src/presetVideoDirector');
const steps = require('@si/core/src/imperialVideoLabSteps');
const genreRouting = require('../lib/videoGenreRouting');
const genreDirector = require('@si/core/src/videoGenres/director');
const genreCaptions = require('@si/core/src/videoGenres/transcribe');

const router = express.Router();
const MEDIA_OUT_DIR = path.join(__dirname, '../../tmp/studio-renders');
const BEDS_DIR = path.join(MEDIA_OUT_DIR, 'beds');

async function resolveOrgId(req) {
  if (req.user?.orgId) return req.user.orgId;
  if (req.user?.organizationId) return req.user.organizationId;
  if (req.user?.userId) {
    const member = await prisma.organizationMember.findFirst({ where: { userId: req.user.userId } });
    if (member?.organizationId) return member.organizationId;
  }
  const firstOrg = await prisma.organization.findFirst({ orderBy: { createdAt: 'asc' } });
  return firstOrg?.id || null;
}

async function getProject(req) {
  const orgId = await resolveOrgId(req);
  const pid = req.query.projectId || req.body?.projectId || req.headers['x-project-id'];
  return resolveActiveProject(orgId, pid);
}

function readMeta(row) {
  return safeJsonParse(row?.metadataJson, {});
}

function projectView(row) {
  return {
    ...row,
    outputUrl: row.outputUrl ? refreshMediaUrl(row.outputUrl) : row.outputUrl,
    transcript: safeJsonParse(row.transcriptJson, []),
    broll: safeJsonParse(row.brollJson, []),
    metadata: readMeta(row),
  };
}

function saveDataUrl(dataUrl, filename) {
  const match = String(dataUrl || '').match(/^data:([^;,]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  const mime = String(match[1] || '').trim().toLowerCase();
  const buf = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  if (!buf.length || buf.length > 40 * 1024 * 1024) {
    const err = new Error('That file is empty or larger than 40 MB.');
    err.status = 413;
    throw err;
  }
  fs.mkdirSync(MEDIA_OUT_DIR, { recursive: true });
  let safe = String(filename || 'upload.bin').replace(/[^a-zA-Z0-9._-]/g, '_');
  const inferredExt = extensionForMime(mime);
  if (inferredExt && inferredExt !== '.bin') {
    const parsed = path.parse(safe);
    safe = `${parsed.name}${inferredExt}`;
  }
  const full = path.join(MEDIA_OUT_DIR, safe);
  fs.writeFileSync(full, buf);
  return full;
}

function mediaUrl(filename) {
  return `/api/studio-media/${path.basename(filename)}?v=${Date.now()}`;
}

async function ownVideo(req) {
  const project = await getProject(req);
  const existing = await prisma.videoStudioProject.findFirst({ where: { id: req.params.id, projectId: project.id } });
  return { project, existing };
}

async function completeLabRender(project, existing, onStage = null) {
  const filename = `imperial_${existing.id}.mp4`;
  const rawTranscript = safeJsonParse(existing.transcriptJson, []);
  const meta = readMeta(existing);
  const pipelineSettings = meta?.videoPipeline?.settings || {};
  const cutRanges = Array.isArray(pipelineSettings.cutRanges) ? pipelineSettings.cutRanges : [];
  // Apply timeline cutRanges non-destructively during render so marked cuts are omitted from the output MP4
  const transcript = cutRanges.length
    ? rawTranscript.map((w) => {
        if (!w || w.deleted) return w;
        const mid = ((Number(w.start) || 0) + (Number(w.end) || Number(w.start) || 0)) / 2;
        const inCut = cutRanges.some((r) => mid >= Number(r.start) && mid <= Number(r.end));
        return inCut ? { ...w, deleted: true } : w;
      })
    : rawTranscript;
  const effectiveAspect = pipelineSettings.aspectRatio || existing.aspectRatio || '9:16';
  const effectiveCaptionStyle = pipelineSettings.captionStyle || existing.captionStyle || 'imperial_gold';
  const effectiveTitle = String(pipelineSettings.textOverlay || existing.title || '').trim();
  const genrePreset = meta.genrePreset || resolveGenrePreset(pipelineSettings.genre || meta.studioSpec?.genreId || '');
  const formatPreset = meta.formatPreset || resolveFormatPreset(meta.studioSpec?.formatId || existing.formatTemplate || '');
  const varietyOn = require('@si/core/src/videoVariety/recipe').isVarietyEnabled(pipelineSettings.variety ?? meta.variety);
  const exportMusicId = meta.musicId || (pipelineSettings.musicBed && pipelineSettings.musicBed !== 'none' ? (varietyOn && require('@si/core/src/videoVariety/beats').BEDS[pipelineSettings.musicBed] ? pipelineSettings.musicBed : 'soft-pad') : undefined);
  const beatMusicPath = varietyOn && ((exportMusicId && exportMusicId !== 'none') || meta.musicPath) ? steps.resolveExportBed({ musicId: exportMusicId, musicPath: meta.musicPath }, BEDS_DIR) : null;
  await require('../lib/videoMediaVault').loadVideoMediaVault(prisma);
  const rendered = await renderStudioMp4({
    beatMusicPath: beatMusicPath || '',
    outputDir: MEDIA_OUT_DIR,
    filename,
    title: effectiveTitle || existing.title,
    topic: meta.topic || existing.title,
    aspectRatio: effectiveAspect,
    durationSec: meta.studioSpec?.targetDurationSec,
    transcript,
    scriptText: existing.scriptText,
    captionStyle: effectiveCaptionStyle || genrePreset?.captionStyle || 'imperial_gold',
    voiceId: existing.voiceId || genrePreset?.voiceId || 'v_imperial_pro',
    burnTitle: meta.burnTitle !== false && effectiveTitle.length > 0,
    queries: Array.isArray(meta.visualQueries) && meta.visualQueries.length ? meta.visualQueries : null,
    formatPreset,
    genrePreset,
    beats: Array.isArray(meta.beats) ? meta.beats : null,
    onStage,
    faceSafeOverlays: pipelineSettings.faceSafeOverlays ?? meta.faceSafeOverlays,
    topicRelevance: pipelineSettings.topicRelevance ?? meta.topicRelevance,
    keywords: Array.isArray(meta.keywords) ? meta.keywords : [],
    variety: pipelineSettings.variety ?? meta.variety,
    videoId: String(existing.id),
    captionStyleChosen: Boolean(pipelineSettings.captionStyle || meta.captionStyleChosen),
    brandColor: pipelineSettings.brandColor || meta.brandColor || null,
  });
  if (!rendered.ok) {
    return {
      status: rendered.ffmpegMissing ? 503 : 500,
      body: {
        ok: false,
        error: rendered.note || 'Export failed. The project was not marked ready.',
        rendered,
      },
    };
  }
  const effectiveMeta = {
    ...meta,
    musicId: exportMusicId,
    musicVolume: meta.musicVolume ?? pipelineSettings.musicVolume,
  };
  const finished = await steps.applyExportExtras({
    videoPath: rendered.path,
    meta: effectiveMeta,
    bedsDir: BEDS_DIR,
  });
  rendered.finishNotes = finished.notes || [];
  if (finished.ok && fs.existsSync(rendered.path)) {
    rendered.sizeBytes = fs.statSync(rendered.path).size;
  }
  const copied = await copyRenderToOrgStorage({
    orgId: project.organizationId,
    projectName: project.brandName || project.name,
    folder: 'renders',
    localPath: rendered.path,
    url: mediaUrl(filename),
    outputDir: MEDIA_OUT_DIR,
  });
  const publicUrl = copied.url;
  const nextMeta = videoContract.mergeProjectMetadata(
    existing.metadataJson,
    {
      pipelineStatus: 'ready',
      renderTarget: 'cloud',
      mediaRefs: copied.ref ? { renderedMediaRef: copied.ref } : undefined,
      lastEditedBySurface: 'web',
    },
    { bumpVersion: true, legacyStatus: 'ready' },
  );
  if (rendered.media) nextMeta.mediaReport = rendered.media;
  const updated = await prisma.videoStudioProject.update({
    where: { id: existing.id },
    data: {
      status: 'ready',
      outputUrl: publicUrl,
      aspectRatio: effectiveAspect,
      captionStyle: effectiveCaptionStyle,
      metadataJson: JSON.stringify(nextMeta),
    },
  });
  await prisma.mediaAsset.create({
    data: {
      projectId: project.id,
      name: `${existing.title} (${existing.isAiGenerated ? 'AI Video' : 'Video'})`,
      url: publicUrl,
      assetType: 'video',
      mimeType: 'video/mp4',
      tags: JSON.stringify([
        existing.mode,
        existing.formatTemplate,
        existing.funnelStage,
        existing.isAiGenerated ? 'ai-generated' : 'original-footage',
      ].filter((tag) => tag)),
      sizeBytes: rendered.sizeBytes || null,
    },
  });
  await dispatchWebhookEvent(prisma, project.id, 'video.rendered', {
    videoProjectId: updated.id,
    title: updated.title,
    isAiGenerated: updated.isAiGenerated,
    outputUrl: publicUrl,
  });
  return {
    status: 200,
    body: { ok: true, rendered, mediaSummary: rendered.mediaSummary || null, mediaBudget: rendered.media?.budget || null, project: projectView(updated) },
  };
}

router.get('/video/engines', (_req, res) => {
  res.json({ ok: true, engines: getConnectedVideoEnginesSummary() });
});

router.get('/video/genres', (req, res) => {
  const reg = genreRouting.registry;
  const tab = req.query.tab ? reg.getTab(req.query.tab) : null;
  if (req.query.tab && !tab) return res.status(404).json({ ok: false, error: 'Unknown video tab.' });
  const tabs = reg.listTabs().filter((t) => !tab || t.id === tab.id)
    .map((t) => ({ ...t, genres: reg.listGenres(t.id).map(reg.publicGenre) }));
  res.json({ ok: true, version: reg.catalog.version, tabs });
});

router.get('/video/genres/readiness', async (req, res) => {
  try {
    await genreRouting.loadAdminVault(prisma);
    const reg = genreRouting.registry;
    if (req.query.tab && !reg.getTab(req.query.tab)) return res.status(404).json({ ok: false, error: 'Unknown video tab.' });
    if (req.query.tab && req.query.genreId) {
      return res.json({ ok: true, genre: reg.preflight(req.query.tab, req.query.genreId, { topic: String(req.query.topic || '') }) });
    }
    res.json({ ok: true, ...reg.readinessReport({ tab: req.query.tab || undefined }) });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

router.post('/video/silence', async (req, res) => {
  try {
    const project = await getProject(req);
    await genreRouting.loadAdminVault(prisma);
    const routed = genreRouting.routeGenre('auto-edit', req.body || {});
    const genre = routed.genre;
    const pace = ['off', 'natural', 'tight', 'extreme'].includes(req.body?.pace) ? req.body.pace : (genre?.pacing.silence || 'tight');
    const editCaption = genre ? (genreRouting.normalizeCaptionStyle(req.body?.captionStyle) || genre.captions.preset) : (req.body?.captionStyle || 'imperial_gold');
    const source = saveDataUrl(req.body?.dataUrl, `silence-src-${Date.now()}.mp4`);
    if (!source) return res.status(400).json({ error: 'Upload a talking-head video first.' });
    const output = path.join(MEDIA_OUT_DIR, `silence-${pace}-${Date.now()}.mp4`);
    const cut = await steps.cutSilence({
      inputPath: source,
      outputPath: output,
      pace,
      aspectRatio: req.body?.aspectRatio || '9:16',
      formatTemplate: req.body?.formatTemplate || 'B-roll Grid',
      captionStyle: editCaption,
      genre,
      variety: req.body?.variety,
    });
    if (!cut.ok) return res.status(cut.ffmpegMissing ? 503 : 500).json({ ok: false, error: cut.note, cut, sourceKept: true });
    let spoken = null;
    let genreInfo = null;
    if (genre) {
      spoken = req.body?.captions === false ? null : await genreCaptions.transcribeMedia(output);
      let cutaways = 0;
      if (spoken && req.body?.autoBroll !== false) {
        try { cutaways = await require('@si/core/src/videoGenres/cutaways').insertCutaways({ videoPath: output, genre, topic: req.body?.topic || '', script: spoken.text, aspectRatio: req.body?.aspectRatio || '9:16' }); } catch { cutaways = 0; }
      }
      const captioned = spoken ? await genreCaptions.burnCaptions({ videoPath: output, segments: spoken.segments, genre, captionStyle: editCaption }) : false;
      const music = genreRouting.musicFor(genre, req.body?.music !== false);
      if (music.musicId !== 'none') await steps.applyExportExtras({ videoPath: output, meta: music, bedsDir: BEDS_DIR });
      genreInfo = genreRouting.genreReport(routed, { transcribed: !!spoken, captionsBurned: captioned, musicId: music.musicId, brollCutaways: cutaways });
    }
    const copied = await copyRenderToOrgStorage({
      orgId: project.organizationId,
      projectName: project.brandName || project.name,
      folder: 'renders',
      localPath: output,
      url: mediaUrl(output),
      outputDir: MEDIA_OUT_DIR,
    });
    const asset = await prisma.mediaAsset.create({
      data: {
        projectId: project.id,
        name: String(req.body?.title || `Auto-Edit (${pace})`).slice(0, 120),
        url: copied.url,
        assetType: 'video',
        mimeType: 'video/mp4',
        tags: JSON.stringify(['auto-edit', 'silence', pace, ...(genre ? [genre.id] : [])]),
        sizeBytes: fs.existsSync(output) ? fs.statSync(output).size : null,
      },
    });
    const scriptText = String(req.body?.scriptText || spoken?.text || `Auto-edited talking-head video (${pace} silence cut, ${cut.originalSec}s → ${cut.finalSec}s).`).trim();
    const createdProject = await prisma.videoStudioProject.create({
      data: {
        projectId: project.id,
        title: String(req.body?.title || `Auto-Edit (${pace})`).slice(0, 120),
        mode: 'auto-edit',
        formatTemplate: String(req.body?.formatTemplate || 'B-roll Grid'),
        aspectRatio: String(req.body?.aspectRatio || '9:16'),
        captionStyle: String(editCaption),
        scriptText,
        transcriptJson: JSON.stringify(buildTranscriptFromScript(scriptText)),
        brollJson: '[]',
        isAiGenerated: false,
        status: 'ready',
        outputUrl: copied.url,
        metadataJson: JSON.stringify({
          videoPipeline: { pipelineStatus: 'ready', setupMode: 'auto-edit', version: 1 },
          silenceCut: { pace, originalSec: cut.originalSec, finalSec: cut.finalSec, removedSec: cut.removedSec },
          autoBroll: req.body?.autoBroll !== false,
          ...(genreInfo ? { genre: genreInfo } : {}),
        }),
      },
    });
    res.json({ ok: true, cut, asset, project: projectView(createdProject), outputUrl: copied.url, sourceKept: fs.existsSync(source), ...(genreInfo ? { genre: genreInfo } : {}) });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(e.status || 500).json({ ok: false, error: e.message });
  }
});

router.post('/video/projects/:id/retakes', async (req, res) => {
  try {
    const { existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const found = steps.detectRetakes(safeJsonParse(existing.transcriptJson, []));
    res.json({ ok: true, ...found });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/projects/:id/retakes/apply', async (req, res) => {
  try {
    const { existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    if (req.body?.confirm !== true) {
      return res.json({
        ok: true,
        cancelled: true,
        note: 'Nothing was cut. Confirm the listed takes before a word is removed.',
        project: projectView(existing),
      });
    }
    const transcript = safeJsonParse(existing.transcriptJson, []);
    const applied = steps.applyRetakeChoice(transcript, req.body?.dropIds || []);
    const updated = await prisma.videoStudioProject.update({
      where: { id: existing.id },
      data: { transcriptJson: JSON.stringify(applied.transcript) },
    });
    res.json({ ok: true, removed: applied.removed, project: projectView(updated) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/audiogram', async (req, res) => {
  try {
    const project = await getProject(req);
    const audio = saveDataUrl(req.body?.dataUrl, `audio-${Date.now()}.wav`);
    if (!audio) return res.status(400).json({ error: 'Upload an MP3 or WAV file.' });
    const output = path.join(MEDIA_OUT_DIR, `audiogram-${Date.now()}.mp4`);
    let captionText = String(req.body?.scriptText || '').trim();
    const audioTitle = String(req.body?.title || 'Audio to Video').trim();
    await genreRouting.loadAdminVault(prisma);
    const routed = genreRouting.routeGenre('audio', req.body || {});
    const genre = routed.genre;
    const spoken = genre && !genre.noTranscribe ? await genreCaptions.transcribeMedia(audio) : null;
    if (spoken && !captionText) captionText = spoken.text;
    if (!captionText && genre) {
      try {
        const aiCap = await genreDirector.generateGenreText({
          temperature: 0.6,
          systemInstruction: 'Write one crisp 12-18 word caption for a ' + genre.label + ' video. Return ONLY the single sentence.',
          prompt: 'Title: ' + audioTitle + genreDirector.genrePromptBlock(genre),
        });
        if (aiCap?.text) captionText = aiCap.text.replace(/^["']|["']$/g, '').trim().slice(0, 140);
      } catch { /* keep fallback */ }
      if (!captionText) captionText = genreDirector.offlineLines(genre, req.body?.topic || audioTitle, 1)[0];
    }
    if (!captionText) {
      try {
        const aiCap = await geminiGenerateText({
          preferCli: false,
          temperature: 0.6,
          systemInstruction: 'Write one crisp 12-18 word punchy caption summary for a vertical podcast audiogram. Return ONLY the single sentence.',
          prompt: `Podcast clip title: ${audioTitle}`,
        });
        if (aiCap?.text) captionText = aiCap.text.replace(/^["']|["']$/g, '').trim().slice(0, 140);
      } catch { /* keep fallback */ }
    }
    const audioAspect = req.body?.aspectRatio === '16:9' ? '16:9' : '9:16';
    await require('../lib/videoMediaVault').loadVideoMediaVault(prisma);
    const rendered = await steps.renderAudiogram({
      audioPath: audio,
      outputPath: output,
      title: audioTitle,
      topic: req.body?.topic || audioTitle || 'podcast studio audio',
      scriptText: captionText,
      aspectRatio: audioAspect,
      variety: req.body?.variety,
      genre,
      segments: spoken ? spoken.segments : null,
    });
    if (!rendered.ok) return res.status(rendered.ffmpegMissing ? 503 : 500).json({ ok: false, error: rendered.note, rendered });
    const copied = await copyRenderToOrgStorage({
      orgId: project.organizationId,
      projectName: project.brandName || project.name,
      folder: 'renders',
      localPath: output,
      url: mediaUrl(output),
      outputDir: MEDIA_OUT_DIR,
    });
    const asset = await prisma.mediaAsset.create({
      data: {
        projectId: project.id,
        name: String(req.body?.title || 'Audio to Video').slice(0, 120),
        url: copied.url,
        assetType: 'video',
        mimeType: 'video/mp4',
        tags: JSON.stringify(['audiogram', 'audio-to-video']),
        sizeBytes: rendered.sizeBytes,
      },
    });
    const genreInfo = genre ? genreRouting.genreReport(routed, { transcribed: !!spoken, captionsBurned: !!spoken }) : null;
    const scriptText = String(req.body?.scriptText || spoken?.text || req.body?.title || 'Audio converted into 9:16 studio audiogram video with reactive waveform and kinetic captions.').trim();
    const createdProject = await prisma.videoStudioProject.create({
      data: {
        projectId: project.id,
        title: String(req.body?.title || 'Audio to Video').slice(0, 120),
        mode: 'audiogram',
        formatTemplate: 'B-roll Grid',
        aspectRatio: audioAspect,
        captionStyle: genre ? genre.captions.preset : 'imperial_gold',
        scriptText,
        transcriptJson: JSON.stringify(buildTranscriptFromScript(scriptText)),
        brollJson: '[]',
        isAiGenerated: false,
        status: 'ready',
        outputUrl: copied.url,
        metadataJson: JSON.stringify({
          videoPipeline: { pipelineStatus: 'ready', setupMode: 'audiogram', version: 1 },
          audiogram: { durationSec: rendered.durationSec, audio: rendered.audio, motion: rendered.motion },
          ...(genreInfo ? { genre: genreInfo } : {}),
        }),
      },
    });
    res.json({ ok: true, rendered, asset, project: projectView(createdProject), outputUrl: copied.url, ...(genreInfo ? { genre: genreInfo } : {}) });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(e.status || 500).json({ ok: false, error: e.message });
  }
});

router.post('/video/clip-shorts', async (req, res) => {
  try {
    const project = await getProject(req);
    const source = saveDataUrl(req.body?.dataUrl, `long-${Date.now()}.mp4`);
    if (!source) return res.status(400).json({ error: 'Upload a video to cut into shorts.' });
    let clips = Array.isArray(req.body?.clips) ? req.body.clips.slice(0, 8) : [];
    await genreRouting.loadAdminVault(prisma);
    const routed = genreRouting.routeGenre('clip', req.body || {});
    const genre = routed.genre;
    const spoken = genre && req.body?.captions !== false ? await genreCaptions.transcribeMedia(source, { maxSec: 600 }) : null;
    if (clips.length < 1 && req.body?.autoDetect !== false) {
      clips = steps.autoDetectViralClips(source, Number(req.body?.clipCount) || 3, genre ? { clipSec: genre.pacing.clipSec } : {});
      const clipTopic = String(req.body?.topic || req.body?.title || '').trim();
      if (genre && clips.length) {
        const hookTopic = genreRouting.cleanTopic(clipTopic);
        const excerpts = clips.map((c) => genreRouting.segmentsIn(spoken?.segments, Number(c.start), Number(c.end)).map((s) => s.text).join(' ').slice(0, 400));
        let lines = [];
        const trends = req.body?.research === true ? await genreRouting.researchHooks({ topic: hookTopic, project, email: req.user?.email }) : [];
        if (hookTopic || spoken) {
          try {
            const aiHooks = await genreDirector.generateGenreText({
              temperature: 0.65,
              systemInstruction: 'Write ' + clips.length + ' punchy 4-7 word short-form hook titles (one per line, no numbering, no quotes).',
              prompt: 'Video topic: ' + (hookTopic || 'see transcript') + genreDirector.genrePromptBlock(genre) + (trends.length ? '\nTrending angles for inspiration: ' + trends.join(' | ') : '') + (spoken ? '\nClip transcripts:\n' + excerpts.map((e, i) => (i + 1) + '. ' + e).join('\n') : ''),
            });
            lines = String(aiHooks?.text || '').split(/\r?\n/).map((l) => l.replace(/^[\s\d.*\-•)]+/, '').replace(/^["']|["']$/g, '').trim()).filter(Boolean);
          } catch { /* offline hooks */ }
        }
        const fallback = genreDirector.clipHooks(genre, hookTopic, clips.length, excerpts);
        clips = clips.map((c, idx) => ({ ...c, title: (lines[idx] || fallback[idx] || c.title).slice(0, 64) }));
      } else if (clipTopic && clips.length) {
        try {
          const aiHooks = await geminiGenerateText({
            preferCli: false,
            temperature: 0.65,
            systemInstruction: `Write ${clips.length} punchy 4-7 word viral short hook titles (one per line, no numbering, no quotes) for a video about the given topic.`,
            prompt: `Video topic: ${clipTopic}`,
          });
          const lines = String(aiHooks?.text || '')
            .split(/\r?\n/)
            .map((l) => l.replace(/^[\s\d.*\-•)]+/, '').replace(/^["']|["']$/g, '').trim())
            .filter(Boolean);
          clips = clips.map((c, idx) => ({
            ...c,
            title: lines[idx] ? lines[idx].slice(0, 64) : c.title,
          }));
        } catch { /* keep default clip titles */ }
      }
    }
    if (clips.length < 1) return res.status(400).json({ error: 'Add at least one start and end.' });
    const targetAspect = ['9:16', '16:9', '1:1'].includes(String(req.body?.aspectRatio)) ? String(req.body.aspectRatio) : '9:16';
    const made = [];
    for (let i = 0; i < clips.length; i += 1) {
      const clip = clips[i] || {};
      const output = path.join(MEDIA_OUT_DIR, `short-${Date.now()}-${i}.mp4`);
      const clipTitle = String(clip.title || `Viral Short #${i + 1}`).slice(0, 120);
      const cut = await steps.clipRange({
        inputPath: source,
        outputPath: output,
        startSec: clip.start,
        endSec: clip.end,
        aspectRatio: targetAspect,
        hookTitle: clipTitle,
        genre,
        variety: req.body?.variety,
      });
      if (!cut.ok) {
        made.push({ ok: false, error: cut.note, ffmpegMissing: !!cut.ffmpegMissing, index: i });
        continue;
      }
      const clipSegs = spoken ? genreRouting.segmentsIn(spoken.segments, cut.startSec, cut.endSec) : [];
      const captioned = clipSegs.length ? await genreCaptions.burnCaptions({ videoPath: output, segments: clipSegs, genre, offsetSec: cut.startSec, durationSec: cut.durationSec, captionStyle: genreRouting.normalizeCaptionStyle(req.body?.captionStyle) }) : false;
      if (genre) {
        const clipMusic = genreRouting.musicFor(genre, req.body?.music !== false);
        if (clipMusic.musicId !== 'none') await steps.applyExportExtras({ videoPath: output, meta: clipMusic, bedsDir: BEDS_DIR });
      }
      const script = clipSegs.length ? clipSegs.map((s) => s.text).join(' ') : `Clip from ${clip.start}s to ${clip.end}s.`;
      const sizeBytes = fs.existsSync(output) ? fs.statSync(output).size : null;
      const copiedShort = await copyRenderToOrgStorage({
        orgId: project.organizationId,
        projectName: project.brandName || project.name,
        folder: 'renders',
        localPath: output,
        url: mediaUrl(output),
        outputDir: MEDIA_OUT_DIR,
      });
      await prisma.mediaAsset.create({
        data: {
          projectId: project.id,
          name: clipTitle,
          url: copiedShort.url,
          assetType: 'video',
          mimeType: 'video/mp4',
          tags: JSON.stringify(['clip-shorts', 'viral-short']),
          sizeBytes,
        },
      });
      const created = await prisma.videoStudioProject.create({
        data: {
          projectId: project.id,
          title: clipTitle,
          mode: 'talking_head',
          formatTemplate: 'Viral Short',
          ...(genre ? { captionStyle: genreRouting.normalizeCaptionStyle(req.body?.captionStyle) || genre.captions.preset } : {}),
          aspectRatio: ['9:16', '16:9', '1:1'].includes(String(req.body?.aspectRatio)) ? String(req.body.aspectRatio) : '9:16',
          scriptText: script,
          transcriptJson: JSON.stringify(buildTranscriptFromScript(script)),
          brollJson: '[]',
          status: 'ready',
          outputUrl: copiedShort.url,
          metadataJson: JSON.stringify({
            videoPipeline: { pipelineStatus: 'ready', setupMode: 'clip-shorts', version: 1 },
            clip: { start: clip.start, end: clip.end },
            sourceKept: true,
            ...(genre ? { genre: genreRouting.genreReport(routed, { transcribed: clipSegs.length > 0, captionsBurned: captioned }) } : {}),
          }),
        },
      });
      made.push({ ok: true, project: projectView(created), durationSec: cut.durationSec, sizeBytes });
    }
    const succeeded = made.filter((c) => c.ok);
    if (!succeeded.length) {
      const anyFfmpegMissing = made.some((c) => c.ffmpegMissing);
      const firstErr = made[0]?.error || 'No viral clips could be sliced from that file.';
      return res.status(anyFfmpegMissing ? 503 : 500).json({ ok: false, error: firstErr, clips: made, sourceKept: fs.existsSync(source) });
    }
    res.json({ ok: true, clips: made, sourceKept: fs.existsSync(source), ...(genre ? { genre: genreRouting.genreReport(routed, { transcribed: !!spoken }) } : {}) });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(e.status || 500).json({ ok: false, error: e.message });
  }
});

async function translateLines(lines, language) {
  const source = (lines || []).map((line) => String(line || '').trim()).filter(Boolean);
  if (!source.length) return { skipped: true, note: 'There are no caption lines to translate.', lines: [] };
  const gem = await geminiGenerateText({
    preferCli: true,
    temperature: 0.2,
    systemInstruction: `Translate each line into ${language}. Return one translated line per input line, with the same count, and no numbering.`,
    prompt: source.join('\n'),
  });
  const text = String(gem?.text || '').trim();
  if (!text) {
    return { skipped: true, note: `Translation skipped. No AI key answered for ${language}.`, lines: [], source: 'skipped' };
  }
  const translated = text.split(/\r?\n/).map((line) => line.replace(/^\d+[\).\s-]+/, '').trim()).filter(Boolean);
  if (translated.length < source.length) {
    return { skipped: true, note: 'The AI reply did not return every line. Nothing was invented to fill the gap.', lines: [], source: 'skipped' };
  }
  return { skipped: false, lines: translated.slice(0, source.length), source: 'ai', provider: gem.model || 'ai' };
}

router.post('/video/projects/:id/translate', async (req, res) => {
  try {
    const { existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const language = String(req.body?.language || 'Spanish').slice(0, 40);
    const transcript = safeJsonParse(existing.transcriptJson, []);
    const cues = [];
    const words = transcript.filter((w) => w && !w.deleted);
    for (let i = 0; i < words.length; i += 5) {
      cues.push(words.slice(i, i + 5).map((w) => w.word).join(' '));
    }
    const translated = req.body?.lines
      ? { skipped: false, lines: req.body.lines, source: 'typed' }
      : await translateLines(cues.length ? cues : [existing.scriptText], language);
    const meta = readMeta(existing);
    meta.translation = { language, original: cues.length ? cues : [existing.scriptText], ...translated };
    const updated = await prisma.videoStudioProject.update({
      where: { id: existing.id },
      data: { metadataJson: JSON.stringify(meta) },
    });
    res.json({ ok: true, translation: meta.translation, project: projectView(updated) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/projects/:id/network-caption', async (req, res) => {
  try {
    const { existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const platform = String(req.body?.platform || 'linkedin').slice(0, 40);
    let caption = { skipped: true, text: '', source: 'skipped', note: `Caption rewrite skipped. No AI key answered for ${platform}.` };
    if (req.body?.text) {
      caption = { skipped: false, text: String(req.body.text), source: 'typed', note: null };
    } else {
      const gem = await geminiGenerateText({
        temperature: 0.4,
        systemInstruction: `Rewrite this as a ${platform} post caption. Return only the caption.`,
        prompt: existing.scriptText,
      });
      if (gem?.text) caption = { skipped: false, text: gem.text.trim(), source: 'ai', note: null, provider: gem.model || 'ai' };
    }
    const meta = readMeta(existing);
    meta.networkCaption = { platform, ...caption };
    const updated = await prisma.videoStudioProject.update({
      where: { id: existing.id },
      data: { metadataJson: JSON.stringify(meta) },
    });
    res.json({ ok: true, networkCaption: meta.networkCaption, project: projectView(updated) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/video/jobs', async (req, res) => {
  try {
    const project = await getProject(req);
    const jobs = await prisma.job.findMany({
      where: { projectId: project.id, type: 'lab-render' },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    res.json({
      ok: true,
      jobs: jobs.map((job) => ({ ...job, payload: safeJsonParse(job.payload, {}), result: safeJsonParse(job.result, {}) })),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/video/jobs/:jobId', async (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  try {
    const project = await getProject(req);
    const job = await prisma.job.findFirst({ where: { id: req.params.jobId, projectId: project.id, type: 'lab-render' } });
    if (!job) return res.status(404).json({ error: 'Render job not found' });
    res.json({ ok: true, job: { ...job, payload: safeJsonParse(job.payload, {}), result: safeJsonParse(job.result, {}) } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/projects/:id/render-async', async (req, res) => {
  try {
    const { project, existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const job = await prisma.job.create({
      data: {
        type: 'lab-render',
        projectId: project.id,
        status: 'running',
        payload: JSON.stringify({ videoProjectId: existing.id, title: existing.title }),
      },
    });
    res.json({ ok: true, job: { id: job.id, status: job.status, videoProjectId: existing.id } });
    setImmediate(async () => {
      try {
        const fresh = await prisma.videoStudioProject.findFirst({ where: { id: existing.id, projectId: project.id } });
        const outcome = await completeLabRender(project, fresh);
        await prisma.job.update({
          where: { id: job.id },
          data: {
            status: outcome.status === 200 ? 'ready' : 'failed',
            result: JSON.stringify(outcome.body?.rendered || { error: outcome.body?.error }),
          },
        });
      } catch (err) {
        await prisma.job.update({
          where: { id: job.id },
          data: { status: 'failed', result: JSON.stringify({ error: err.message }) },
        }).catch(() => {});
      }
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/url-to-ad/finish', async (req, res) => {
  try {
    const project = await getProject(req);
    const url = String(req.body?.url || '').trim();
    if (!url) return res.status(400).json({ error: 'Product or landing page URL required' });
    const scripts = await generateUrlToVideoScripts({
      url,
      brandName: project.brandName || project.name || 'Social Imperialism',
    });
    const dna = await ensureBrandDna(prisma, project);
    const products = safeJsonParse(dna.productsJson, []);
    const product = {
      id: `prod_${Date.now()}`,
      name: String(req.body?.productName || scripts.title || 'Product').slice(0, 80),
      url,
      savedAt: new Date().toISOString(),
    };
    products.push(product);
    await prisma.brandDna.update({ where: { id: dna.id }, data: { productsJson: JSON.stringify(products) } });
    let photoPath = null;
    let photoNote = null;
    if (req.body?.photoDataUrl) {
      photoPath = saveDataUrl(req.body.photoDataUrl, `product-${Date.now()}.png`);
    }
    const musicId = req.body?.musicId || 'none';
    const knownBed = musicId === 'soft-pad' || !!require('@si/core/src/videoVariety/beats').BEDS[musicId];
    const musicNote = musicId && musicId !== 'none' && !knownBed
      ? 'That music bed is missing. The voice will still render.'
      : null;
    const script = scripts.variations?.[0]?.script || scripts.title;
    const transcript = buildTranscriptFromScript(script);
    const meta = {
      productId: product.id,
      musicId: knownBed ? musicId : 'none',
      musicNote,
      overlayPath: photoPath,
      burnTitle: true,
    };
    const created = await prisma.videoStudioProject.create({
      data: {
        projectId: project.id,
        title: product.name,
        mode: 'url_to_video',
        sourceUrl: url,
        scriptText: script,
        transcriptJson: JSON.stringify(transcript),
        brollJson: JSON.stringify(autoMatchBrollFromTranscript(transcript, product.name)),
        status: 'draft',
        metadataJson: JSON.stringify(meta),
      },
    });
    const outcome = await completeLabRender(project, created);
    res.status(outcome.status).json({ ...outcome.body, product, photoNote, musicNote });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/talking-photo', async (req, res) => {
  try {
    const project = await getProject(req);
    const image = saveDataUrl(req.body?.imageDataUrl, `portrait-${Date.now()}.png`);
    if (!image) return res.status(400).json({ error: 'Upload a portrait.' });
    const audio = req.body?.audioDataUrl ? saveDataUrl(req.body.audioDataUrl, `voice-${Date.now()}.wav`) : null;
    const output = path.join(MEDIA_OUT_DIR, `talking-${Date.now()}.mp4`);
    const lip = await steps.tryLipSync({
      imageUrl: req.body?.imageUrl,
      audioUrl: req.body?.audioUrl,
      outputPath: output,
    });
    let rendered;
    if (lip.used && fs.existsSync(output)) {
      rendered = { ok: true, outputPath: output, mouth: lip.mouth, note: lip.note, sizeBytes: fs.statSync(output).size };
    } else {
      rendered = await steps.renderStillVoice({
        imagePath: image,
        outputPath: output,
        scriptText: req.body?.scriptText || '',
        voiceId: req.body?.voiceId || 'v_imperial_pro',
        audioPath: audio,
        title: 'Talking photo',
      });
      rendered.mouth = 'still image plus voice';
      rendered.note = lip.note || 'still image plus voice';
    }
    if (!rendered.ok) return res.status(rendered.ffmpegMissing ? 503 : 500).json({ ok: false, error: rendered.note, rendered });
    const copied = await copyRenderToOrgStorage({
      orgId: project.organizationId,
      projectName: project.brandName || project.name,
      folder: 'renders',
      localPath: output,
      url: mediaUrl(output),
      outputDir: MEDIA_OUT_DIR,
    });
    const asset = await prisma.mediaAsset.create({
      data: {
        projectId: project.id,
        name: 'Talking photo',
        url: copied.url,
        assetType: 'video',
        mimeType: 'video/mp4',
        tags: JSON.stringify(['talking-photo', rendered.mouth]),
        sizeBytes: rendered.sizeBytes || fs.statSync(output).size,
      },
    });
    res.json({ ok: true, rendered, asset, mouth: rendered.mouth });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(500).json({ error: e.message });
  }
});

router.get('/video/avatars', async (req, res) => {
  try {
    const project = await getProject(req);
    const rows = await prisma.mediaAsset.findMany({
      where: { projectId: project.id, assetType: 'avatar' },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });
    res.json({
      ok: true,
      avatars: rows.map((row) => ({ ...row, url: refreshMediaUrl(row.url), tags: safeJsonParse(row.tags, {}) })),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/avatars', async (req, res) => {
  try {
    const project = await getProject(req);
    const kind = String(req.body?.kind || 'sentence');
    let file = null;
    let label = '';
    let motionPath = null;
    if (kind === 'upload') {
      file = saveDataUrl(req.body?.imageDataUrl, `avatar-${Date.now()}.png`);
      if (!file) return res.status(400).json({ error: 'Upload a photo.' });
      label = 'Uploaded photo';
    } else if (kind === 'product-name') {
      const name = String(req.body?.productName || '').trim();
      if (!name) return res.status(400).json({ error: 'Enter a product name.' });
      file = path.join(MEDIA_OUT_DIR, `avatar-product-${Date.now()}.png`);
      const card = await steps.renderPortraitCard({
        outputPath: file,
        headline: name,
        subline: 'Generated portrait from a name. The mouth is not moving.',
      });
      if (!card.ok) return res.status(500).json({ error: card.note });
      motionPath = card.motionPath || null;
      label = 'Generated portrait from a name';
    } else if (kind === 'look') {
      file = path.join(MEDIA_OUT_DIR, `avatar-look-${Date.now()}.png`);
      const card = await steps.renderPortraitCard({
        outputPath: file,
        headline: String(req.body?.lookName || 'Campaign host'),
        subline: 'Saved extra look. The mouth is not moving.',
      });
      if (!card.ok) return res.status(500).json({ error: card.note });
      motionPath = card.motionPath || null;
      label = 'Saved extra look';
    } else {
      const sentence = String(req.body?.sentence || '').trim();
      if (!sentence) return res.status(400).json({ error: 'Enter a sentence.' });
      file = path.join(MEDIA_OUT_DIR, `avatar-sentence-${Date.now()}.png`);
      const card = await steps.renderPortraitCard({
        outputPath: file,
        headline: sentence.slice(0, 42),
        subline: 'Presenter drawn from your sentence. The mouth is not moving.',
      });
      if (!card.ok) return res.status(500).json({ error: card.note });
      motionPath = card.motionPath || null;
      label = 'Presenter from a sentence';
    }
    const copiedFile = await copyRenderToOrgStorage({
      orgId: project.organizationId,
      projectName: project.brandName || project.name,
      folder: 'renders',
      localPath: file,
      url: mediaUrl(file),
      outputDir: MEDIA_OUT_DIR,
    });
    const copiedMotion = motionPath
      ? await copyRenderToOrgStorage({
          orgId: project.organizationId,
          projectName: project.brandName || project.name,
          folder: 'renders',
          localPath: motionPath,
          url: mediaUrl(motionPath),
          outputDir: MEDIA_OUT_DIR,
        })
      : null;
    const row = await prisma.mediaAsset.create({
      data: {
        projectId: project.id,
        name: label,
        url: copiedFile.url,
        assetType: 'avatar',
        mimeType: 'image/png',
        tags: JSON.stringify({ kind, label, favorite: false, productName: req.body?.productName || null }),
        sizeBytes: fs.statSync(file).size,
      },
    });
    res.json({
      ok: true,
      avatar: { ...row, tags: safeJsonParse(row.tags, {}) },
      motionUrl: copiedMotion ? copiedMotion.url : null,
    });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(500).json({ error: e.message });
  }
});

router.patch('/video/avatars/:id', async (req, res) => {
  try {
    const project = await getProject(req);
    const row = await prisma.mediaAsset.findFirst({ where: { id: req.params.id, projectId: project.id, assetType: 'avatar' } });
    if (!row) return res.status(404).json({ error: 'Avatar not found' });
    const tags = safeJsonParse(row.tags, {});
    if (req.body?.favorite !== undefined) tags.favorite = !!req.body.favorite;
    const updated = await prisma.mediaAsset.update({ where: { id: row.id }, data: { tags: JSON.stringify(tags) } });
    res.json({ ok: true, avatar: { ...updated, tags } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/two-host', async (req, res) => {
  try {
    const project = await getProject(req);
    const output = path.join(MEDIA_OUT_DIR, `hosts-${Date.now()}.mp4`);
    const rendered = await steps.renderTwoHost({
      outputPath: output,
      left: req.body?.left || {},
      right: req.body?.right || {},
    });
    if (!rendered.ok) return res.status(rendered.ffmpegMissing ? 503 : 500).json({ ok: false, error: rendered.note, rendered });
    const copied = await copyRenderToOrgStorage({
      orgId: project.organizationId,
      projectName: project.brandName || project.name,
      folder: 'renders',
      localPath: output,
      url: mediaUrl(output),
      outputDir: MEDIA_OUT_DIR,
    });
    const asset = await prisma.mediaAsset.create({
      data: {
        projectId: project.id,
        name: 'Two-host video',
        url: copied.url,
        assetType: 'video',
        mimeType: 'video/mp4',
        tags: JSON.stringify(['two-host', ...(rendered.labels || [])]),
        sizeBytes: rendered.sizeBytes,
      },
    });
    res.json({ ok: true, rendered, asset });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/slides', async (req, res) => {
  try {
    const project = await getProject(req);
    const output = path.join(MEDIA_OUT_DIR, `slides-${Date.now()}.mp4`);
    const rendered = await steps.renderSlides({ outputPath: output, slides: req.body?.slides || [], variety: req.body?.variety });
    if (!rendered.ok) return res.status(rendered.ffmpegMissing ? 503 : 500).json({ ok: false, error: rendered.note, rendered });
    const copied = await copyRenderToOrgStorage({
      orgId: project.organizationId,
      projectName: project.brandName || project.name,
      folder: 'renders',
      localPath: output,
      url: mediaUrl(output),
      outputDir: MEDIA_OUT_DIR,
    });
    const asset = await prisma.mediaAsset.create({
      data: {
        projectId: project.id,
        name: 'Slides video',
        url: copied.url,
        assetType: 'video',
        mimeType: 'video/mp4',
        tags: JSON.stringify(['slides']),
        sizeBytes: rendered.sizeBytes,
      },
    });
    res.json({ ok: true, rendered, asset });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/batch', async (req, res) => {
  try {
    const project = await getProject(req);
    const urls = (Array.isArray(req.body?.urls) ? req.body.urls : []).map((u) => String(u || '').trim()).filter(Boolean).slice(0, 10);
    if (!urls.length) return res.status(400).json({ error: 'Add at least one product URL. The cap is 10.' });
    const results = [];
    for (const url of urls) {
      let response;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        response = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': 'SocialImperialismVideoBot/1.2' } });
        clearTimeout(timer);
      } catch (err) {
        results.push({ url, ok: false, error: err?.message || 'This URL could not be opened.' });
        continue;
      }
      if (!response?.ok) {
        results.push({ url, ok: false, error: `URL returned ${response?.status || 'no response'}.` });
        continue;
      }
      const scripts = await generateUrlToVideoScripts({ url, brandName: project.brandName || project.name || 'Social Imperialism' });
      const script = scripts.variations?.[0]?.script || scripts.title || url;
      const created = await prisma.videoStudioProject.create({
        data: {
          projectId: project.id,
          title: String(scripts.title || url).slice(0, 80),
          mode: 'url_to_video',
          sourceUrl: url,
          scriptText: script,
          transcriptJson: JSON.stringify(buildTranscriptFromScript(script)),
          brollJson: '[]',
          status: 'draft',
          metadataJson: JSON.stringify({ batch: true, musicId: 'none' }),
        },
      });
      const outcome = await completeLabRender(project, created);
      results.push({
        url,
        ok: outcome.status === 200,
        projectId: created.id,
        error: outcome.status === 200 ? null : outcome.body?.error,
      });
    }
    res.json({ ok: true, results, cap: 10 });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/projects/:id/title', async (req, res) => {
  try {
    const { existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const meta = readMeta(existing);
    const history = Array.isArray(meta.titleHistory) ? meta.titleHistory : [];
    history.push(existing.title || '');
    meta.titleHistory = history.slice(-20);
    const nextTitle = String(req.body?.title || '').slice(0, 80);
    meta.burnTitle = nextTitle.trim().length > 0;
    const updated = await prisma.videoStudioProject.update({
      where: { id: existing.id },
      data: { title: nextTitle, metadataJson: JSON.stringify(meta) },
    });
    res.json({ ok: true, project: projectView(updated) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/projects/:id/title/undo', async (req, res) => {
  try {
    const { existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const meta = readMeta(existing);
    const history = Array.isArray(meta.titleHistory) ? meta.titleHistory : [];
    const previous = history.length ? history.pop() : '';
    meta.titleHistory = history;
    meta.burnTitle = String(previous || '').trim().length > 0;
    const updated = await prisma.videoStudioProject.update({
      where: { id: existing.id },
      data: { title: previous, metadataJson: JSON.stringify(meta) },
    });
    res.json({ ok: true, project: projectView(updated) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/projects/:id/bed', async (req, res) => {
  try {
    const { existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const musicId = String(req.body?.musicId || 'none');
    const meta = readMeta(existing);
    meta.musicId = musicId;
    const beatBed = !!require('@si/core/src/videoVariety/beats').BEDS[musicId];
    meta.musicNote = beatBed ? 'Built-in beat. It is generated, not a licensed song.' : musicId !== 'none' && musicId !== 'soft-pad'
      ? 'That music file is missing. The voice will still render.'
      : (musicId === 'soft-pad' ? 'Built-in soft pad. It is a generated tone stack, not a licensed song.' : null);
    const updated = await prisma.videoStudioProject.update({
      where: { id: existing.id },
      data: { metadataJson: JSON.stringify(meta) },
    });
    res.json({ ok: true, musicNote: meta.musicNote, project: projectView(updated) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/projects/:id/end-card', async (req, res) => {
  try {
    const { existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const meta = readMeta(existing);
    meta.endCard = {
      enabled: !!req.body?.enabled,
      cta: String(req.body?.cta || 'Open Video Studio for the next cut').slice(0, 80),
    };
    const updated = await prisma.videoStudioProject.update({
      where: { id: existing.id },
      data: { metadataJson: JSON.stringify(meta) },
    });
    res.json({ ok: true, project: projectView(updated) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

async function relevantStockItems(query, topic) {
  const { resolveFreeStockCascade } = require('@si/core/src/autonomousMediaDirector');
  const relevance = require('@si/core/src/videoSafety/topicRelevance');
  const q = relevance.buildSceneQuery({ topic, query, scene: query });
  if (!q) return [];
  const hits = await Promise.all(['Pexels', 'Unsplash', 'Pixabay'].map((api) => resolveFreeStockCascade({
    query: q, preferredApi: api, fallbackApi: api, mediaType: 'photo', topic, scene: query,
  }).catch(() => null)));
  const seen = new Set();
  return hits.filter((h) => h && h.url && !seen.has(h.url) && seen.add(h.url)).map((h, i) => ({
    id: 'stock_' + i, name: h.title || h.tags || q, assetType: 'image', url: h.url,
    thumbnailUrl: h.previewImage || h.url, attribution: h.credit || h.provider, tags: [q], relevance: h.relevance,
  }));
}

router.post('/video/stock', async (req, res) => {
  try {
    const query = String(req.query.q || req.body?.query || '').trim();
    const { isRelevanceEnabled } = require('@si/core/src/videoSafety/videoSafetyConfig');
    if (isRelevanceEnabled()) {
      if (!query) return res.json({ ok: true, items: [], note: 'Enter a topic to search stock.' });
      const items = await relevantStockItems(query, String(req.body?.topic || query));
      return res.json({ ok: true, items, note: items.length ? null : 'No relevant stock results.' });
    }
    const items = searchStockMedia({ query: query || 'studio', type: 'image' });
    if (!items.length) return res.json({ ok: true, items: [], note: 'No stock results.' });
    res.json({ ok: true, items, note: null });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/projects/:id/still', async (req, res) => {
  try {
    const { existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const { isRelevanceEnabled } = require('@si/core/src/videoSafety/videoSafetyConfig');
    let picked = req.body?.url;
    if (!picked && isRelevanceEnabled()) {
      const projectMeta = readMeta(existing);
      const projectTopic = projectMeta.topic || existing.title || '';
      const asked = String(req.body?.query || '').trim();
      const query = !asked || asked.toLowerCase() === 'campaign desk at night' ? projectTopic : asked;
      picked = (await relevantStockItems(query, projectTopic || query))[0]?.url;
      if (!picked) return res.status(404).json({ error: 'No stock image relevant to this video topic was found.' });
    } else if (!picked) {
      picked = searchStockMedia({ query: req.body?.query || 'campaign desk at night', type: 'image' })[0]?.url;
    }
    if (!picked) return res.status(404).json({ error: 'No stock result for that search.' });
    const dest = path.join(MEDIA_OUT_DIR, `still-${Date.now()}.jpg`);
    const got = await steps.downloadFile(picked, dest);
    if (!got.ok) return res.status(502).json({ error: got.note || 'No still could be downloaded.', note: 'No key / no results' });
    const meta = readMeta(existing);
    meta.overlayPath = dest;
    meta.overlayUrl = picked;
    const updated = await prisma.videoStudioProject.update({
      where: { id: existing.id },
      data: { metadataJson: JSON.stringify(meta) },
    });
    res.json({ ok: true, url: picked, project: projectView(updated) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/design/freeform', async (req, res) => {
  try {
    const project = await getProject(req);
    const text = String(req.body?.text || '').trim();
    const image = req.body?.imageDataUrl ? saveDataUrl(req.body.imageDataUrl, `freeform-${Date.now()}.png`) : null;
    const output = path.join(MEDIA_OUT_DIR, `freeform-${Date.now()}.png`);
    const rendered = await steps.renderFreeformPng({
      outputPath: output,
      text,
      x: req.body?.x,
      y: req.body?.y,
      imagePath: image,
    });
    if (!rendered.ok) return res.status(rendered.ffmpegMissing ? 503 : 500).json({ ok: false, error: rendered.note });
    const copied = await copyRenderToOrgStorage({
      orgId: project.organizationId,
      projectName: project.brandName || project.name,
      folder: 'renders',
      localPath: output,
      url: mediaUrl(output),
      outputDir: MEDIA_OUT_DIR,
    });
    const asset = await prisma.mediaAsset.create({
      data: {
        projectId: project.id,
        name: text.slice(0, 80),
        url: copied.url,
        assetType: 'image',
        mimeType: 'image/png',
        tags: JSON.stringify(['freeform-canvas']),
        sizeBytes: rendered.sizeBytes,
      },
    });
    res.json({ ok: true, asset, rendered });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(500).json({ error: e.message });
  }
});

router.post('/design/freeform-motion', async (req, res) => {
  try {
    const project = await getProject(req);
    const text = String(req.body?.text || '').trim();
    const image = req.body?.imageDataUrl ? saveDataUrl(req.body.imageDataUrl, `freeform-motion-${Date.now()}.png`) : null;
    const output = path.join(MEDIA_OUT_DIR, `freeform-motion-${Date.now()}.mp4`);
    const rendered = await steps.renderFreeformMotion({
      outputPath: output,
      text,
      x: req.body?.x,
      y: req.body?.y,
      imagePath: image,
    });
    if (!rendered.ok) return res.status(rendered.ffmpegMissing ? 503 : 500).json({ ok: false, error: rendered.note });
    const copied = await copyRenderToOrgStorage({
      orgId: project.organizationId,
      projectName: project.brandName || project.name,
      folder: 'renders',
      localPath: output,
      url: mediaUrl(output),
      outputDir: MEDIA_OUT_DIR,
    });
    const asset = await prisma.mediaAsset.create({
      data: {
        projectId: project.id,
        name: text.slice(0, 80),
        url: copied.url,
        assetType: 'video',
        mimeType: 'video/mp4',
        tags: JSON.stringify(['freeform-canvas', 'motion']),
        sizeBytes: rendered.sizeBytes,
      },
    });
    res.json({ ok: true, asset, rendered });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/script-with-notes', async (req, res) => {
  try {
    const project = await getProject(req);
    const rows = await prisma.mediaAsset.findMany({
      where: { projectId: project.id, assetType: 'note' },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const contextNotes = rows.map((row) => {
      const tags = safeJsonParse(row.tags, {});
      return tags.useInAi ? String(tags.body || '').trim() : '';
    }).filter(Boolean).join('\n');
    const result = await generateComposerAssist({
      action: 'rewrite',
      text: String(req.body?.topic || 'Write a short video script.'),
      platform: 'linkedin',
      brandName: project.brandName || project.name || 'Social Imperialism',
      contextNotes,
    });
    res.json({ ok: true, ...result });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

const EXPLAINER_STYLE_ALIASES = {
  'kinetic-editorial': 'percussion-type-stomp',
  'clean-saas-diagram': 'spatial-glass-tour',
  'chalkboard-breakdown': 'quote-highlighter-reel',
  'data-chart-story': 'stat-chart-race',
};

function buildStudioModeScript({ topic, brandName, durationSec = 85, genreId = '', formatId = '' }) {
  const cleanTopic = String(topic || 'Creator growth strategy').trim();
  const brand = String(brandName || 'Social Imperialism').trim();
  const dur = Math.max(15, Math.min(180, Number(durationSec) || 85));
  const genreLabel = genreId ? genreId.replace(/_/g, ' ') : 'high-retention studio';
  const formatLabel = formatId ? formatId.replace(/_/g, ' ') : 'B-roll Grid';
  const lines = [
    `Stop scrolling. Here is the truth about ${cleanTopic} that almost nobody tells you.`,
    `In this ${genreLabel} breakdown using our ${formatLabel} format, we cut through the noise so you can take action immediately.`,
    `First, nail the opening hook in under three seconds by calling out the exact mistake costing your audience time and money.`,
    `Second, pair every spoken proof point with zero-repeat HD visuals and bold kinetic captions so viewers stay locked in past the thirty-second mark.`,
    dur >= 60 ? `Third, structure your middle section around real numbers, before-and-after comparisons, and one memorable takeaway viewers want to save and share.` : '',
    dur >= 85 ? `Fourth, close with a crystal-clear next step and a branded end card mastered to minus fourteen LUFS so every platform boosts your watch time.` : '',
    `Follow ${brand} and save this breakdown to put ${cleanTopic} to work today.`,
  ].filter(Boolean);
  return lines.join(' ');
}

function buildAnimatedDocSlides({ topic, brandName, styleMode = 'stylized_3d', durationSec = 90 }) {
  const cleanTopic = String(topic || 'How Ancient Engineers Built Subterranean Aqueducts').trim();
    const brand = String(brandName || 'Social Imperialism').trim();
  return [
    {
      kicker: 'Chapter 1',
      title: cleanTopic.slice(0, 56),
      line: `Beneath the surface of history lies a forgotten breakthrough: ${cleanTopic}.`,
      voiceId: 'v_imperial_pro',
    },
    {
      kicker: 'Chapter 2',
      title: 'The Impossible Challenge',
      line: `Every obstacle seemed insurmountable until early pioneers rethought the fundamentals from the ground up.`,
      voiceId: 'v_imperial_pro',
    },
    {
      kicker: 'Chapter 3',
      title: 'The Turning Point',
      line: `Precision engineering, bold design, and relentless craft turned an ambitious vision into a lasting triumph.`,
      voiceId: 'v_imperial_pro',
    },
    {
      kicker: 'Finale',
      title: 'Why It Still Matters Today',
      line: `The lessons of ${cleanTopic} still shape modern innovation. Follow ${brand} for the next episode.`,
      voiceId: 'v_imperial_pro',
    },
  ];
}

const PRODUCE_MODE_JOBS = new Map();
const PRODUCE_JOB_TTL_MS = 30 * 60 * 1000;

function pruneProduceModeJobs() {
  const now = Date.now();
  for (const [id, job] of PRODUCE_MODE_JOBS.entries()) {
    if ((job.status === "completed" || job.status === "failed") && now - job.updatedAt > PRODUCE_JOB_TTL_MS) {
      PRODUCE_MODE_JOBS.delete(id);
    }
  }
  if (PRODUCE_MODE_JOBS.size > 200) {
    const oldest = [...PRODUCE_MODE_JOBS.values()].sort((a, b) => a.createdAt - b.createdAt);
    for (const j of oldest.slice(0, PRODUCE_MODE_JOBS.size - 200)) PRODUCE_MODE_JOBS.delete(j.id);
  }
}

async function runProduceModeJob({ project, body, onStage }) {
  let statusCode = 200;
  let payload = null;
  const res = {
    status(code) { statusCode = code; return this; },
    json(data) { payload = data; return { status: statusCode, body: data }; },
  };

    const b = body || {};
  const report = (stage, progress) => { if (typeof onStage === "function") onStage(stage, progress); };
  await require('../lib/videoMediaVault').loadVideoMediaVault(prisma);
    const mode = String(b.mode || 'script').trim().toLowerCase();
    let topic = String(b.topic || b.title || '').trim();
    let source = null;
    if (b.sourceUrl) {
      report('Reading the page you linked…', 12);
      try { source = await require('@si/core/src/videoFormats/source').readSource(b.sourceUrl); } catch (e) { return res.status(400).json({ ok: false, error: e.message }); }
      topic = source.title || topic || source.description.slice(0, 100);
    }
    if (!topic) return res.status(400).json({ ok: false, error: 'Enter a topic first to generate your video.' });

    let brandDna = { brandName: project.brandName || project.name || 'Social Imperialism' };
    try {
      const dnaRow = await ensureBrandDna(prisma, project);
      brandDna = hydrateDna(dnaRow);
    } catch { /* fallback to project name */ }
    const brandName = brandDna.brandName || project.brandName || project.name || 'Social Imperialism';
    await genreRouting.loadAdminVault(prisma);
    const enginesConnected = getConnectedVideoEnginesSummary();

    if (mode === 'animated-doc') {
      const docReg = genreRouting.registry;
      const docPick = docReg.getGenre('animated-doc', b.styleMode) ? b.styleMode : (docReg.getGenre('animated-doc', b.genreId) ? b.genreId : (b.styleMode || b.genreId || ''));
      const routed = genreRouting.routeGenre('animated-doc', b, { required: true, id: docPick, topic });
      const genre = routed.genre;
      const styleMode = genre.id;
      const aspectRatio = b.aspectRatio === '16:9' ? '16:9' : '9:16';
      const durationSec = Math.max(30, Math.min(180, Number(b.durationSec) || 90));
      report("Planning 4-scene documentary storyboard & character sheet…", 25);
      const plan = await planAnimatedDocProduction({
        topic,
        styleMode,
        genreId: genre.id,
        aspectRatio,
        durationSec,
        brandDna,
        sourceText: source ? source.text : '',
        formatCard: b.formatCard === true,
      });
      const filename = `animated-doc-${Date.now()}.mp4`;
      const outputPath = path.join(MEDIA_OUT_DIR, filename);
      report("Synthesizing narration & rendering documentary scenes (-14 LUFS)…", 55);
      let rendered = null;
      const docLib = require('@si/core/src/videoFormats/doc');
      if (aspectRatio === '9:16' && b.formatCard !== false && docLib.lookFor(genre.id) && (b.formatCard === true || b.templateId)) {
        try { rendered = await docLib.renderDoc({ outputPath, slides: plan.slides, topic: topic || plan.title, genre, genrePreset: plan.genrePreset }); } catch (e) {
          require('@si/core/src/videoSafety/videoSafetyConfig').createDecisionLog('media').log('doc_layout_failed', { error: String(e && e.message).slice(0, 300) });
          rendered = null;
        }
      }
      if (!rendered) rendered = await steps.renderSlides({
        outputPath,
        slides: plan.slides,
        aspectRatio,
        topic: topic || plan.title,
        colorGrade: plan.genrePreset.colorGrade,
        styleLabel: plan.styleLabel,
        variety: b.variety,
        genre,
        genrePreset: plan.genrePreset,
      });
      if (!rendered.ok) {
        return res.status(rendered.ffmpegMissing ? 503 : 500).json({ ok: false, error: rendered.note || 'Animated Doc render failed.', rendered });
      }
      const docMusic = genreRouting.musicFor(genre, plan.genrePreset.useMusic !== false && b.music !== false);
      if (docMusic.musicId !== 'none') {
        const fin = await steps.applyExportExtras({ videoPath: outputPath, meta: docMusic, bedsDir: BEDS_DIR });
        rendered.finishNotes = fin.notes || [];
        if (fs.existsSync(outputPath)) rendered.sizeBytes = fs.statSync(outputPath).size;
      }
      const copied = await copyRenderToOrgStorage({
        orgId: project.organizationId,
        projectName: brandName,
        folder: 'renders',
        localPath: outputPath,
        url: mediaUrl(filename),
        outputDir: MEDIA_OUT_DIR,
      });
      const scriptText = plan.slides.map((s) => `${s.title}: ${s.line}`).join('\n');
      const transcript = buildTranscriptFromScript(scriptText);
      const formatLabel = styleMode === 'painterly' ? 'Painterly Historical Doc' : 'Animated Documentary';
      const presetReport = {
        mode: 'animated-doc',
        styleMode,
        styleLabel: plan.styleLabel,
        aspectRatio,
        targetDurationSec: durationSec,
        aiScriptEngine: formatWhiteLabelAiEngine(plan.aiProvider),
        voiceEngine: formatWhiteLabelVoiceEngine(rendered.voiceEngine),
        lufsTarget: -14,
        characterSheet: plan.characterSheet,
        cinemaVideoPrompt: plan.grokVideoPrompt,
        enginesConnected,
        mediaSummary: rendered.mediaSummary || null,
        mediaBudget: rendered.media?.budget || null,
        genre: genreRouting.genreReport(routed, { musicId: docMusic.musicId, aiArtCount: rendered.aiArtCount || 0 }),
      };
      const created = await prisma.videoStudioProject.create({
        data: {
          projectId: project.id,
          title: (plan.title || topic).slice(0, 120),
          mode: 'animated-doc',
          formatTemplate: formatLabel,
          funnelStage: 'TOFU',
          scriptText,
          transcriptJson: JSON.stringify(transcript),
          brollJson: JSON.stringify(autoMatchBrollFromTranscript(transcript, topic || plan.title)),
          captionStyle: genre.captions.preset || plan.genrePreset.captionStyle || 'imperial_gold',
          voiceId: genre.voice.id,
          aspectRatio,
          isAiGenerated: true,
          status: 'ready',
          outputUrl: copied.url,
          metadataJson: JSON.stringify({
            videoPipeline: { pipelineStatus: 'ready', setupMode: 'animated-doc', version: 1 },
            animatedDoc: { styleMode, durationSec, slidesCount: plan.slides.length, characterSheet: plan.characterSheet },
            presetReport,
            mediaReport: rendered.media || null,
          }),
        },
      });
      await prisma.mediaAsset.create({
        data: {
          projectId: project.id,
          name: `${(plan.title || topic).slice(0, 80)} (${formatLabel})`,
          url: copied.url,
          assetType: 'video',
          mimeType: 'video/mp4',
          tags: JSON.stringify(['animated-doc', styleMode, aspectRatio, plan.aiProvider]),
          sizeBytes: rendered.sizeBytes || null,
        },
      });
      return res.json({ ok: true, mode, rendered, presetReport, project: projectView(created), outputUrl: copied.url });
    }

    if (mode === 'explainer') {
      const rawStyle = String(b.styleId || b.genreId || b.formatTemplate || 'percussion-type-stomp').trim();
      const routed = genreRouting.routeGenre('explainer', b, { required: true, id: EXPLAINER_STYLE_ALIASES[rawStyle] || rawStyle, topic });
      const genre = routed.genre;
      const styleId = genre.id;
      const aspectRatio = b.aspectRatio === '16:9' ? '16:9' : '9:16';
      const durationSec = Math.max(8, Math.min(60, Number(b.durationSec) || 16));
      report("Planning Code-Motion explainer scenes…", 25);
      const aiStoryboard = await planMotionExplainerScenes({
        topic,
        styleId,
        aspectRatio,
        durationSec,
        brandDna,
      });
      const { renderDesktopBatchExplainerMp4 } = require('@si/core/src/desktopBatchVideoRenderer');
      report("Rendering kinetic scenes + 48 kHz procedural Foley (-14 LUFS)…", 55);
      const rendered = await renderDesktopBatchExplainerMp4({
        topic: topic || (aiStoryboard.ok ? aiStoryboard.title : topic),
        styleId,
        aspectRatio,
        durationSec,
        fps: 30,
        outputDir: MEDIA_OUT_DIR,
        skipBrowserCapture: b.skipBrowserCapture !== false,
        customScenes: aiStoryboard.ok ? aiStoryboard.scenes : (aiStoryboard.fallbackScenes || null),
        enableVoice: b.enableVoice !== false,
        brandContext: { brandName },
        variety: b.variety,
        genreDef: genre,
        genre: genre.directorGenreId,
      });
      const mp4Path = rendered?.outputs?.mp4Path;
      if (!rendered?.success || !mp4Path || !fs.existsSync(mp4Path)) {
        return res.status(rendered?.ffmpegMissing ? 503 : 500).json({ ok: false, error: rendered?.note || 'Motion Explainer MP4 render failed.', rendered });
      }
      const copied = await copyRenderToOrgStorage({
        orgId: project.organizationId,
        projectName: brandName,
        folder: 'renders',
        localPath: mp4Path,
        url: mediaUrl(mp4Path),
        outputDir: MEDIA_OUT_DIR,
      });
      const usedScenes = aiStoryboard.ok ? aiStoryboard.scenes : aiStoryboard.fallbackScenes;
      const scriptText = usedScenes && usedScenes.length
        ? usedScenes.map((s) => `${s.headline}. ${s.narration}`).join(' ')
        : `Motion Explainer (${styleId}): ${topic}. Rendered at ${rendered.resolution} with 48 kHz procedural Foley mastered to -14 LUFS.`;
      const transcript = buildTranscriptFromScript(scriptText);
      const presetReport = {
        mode: 'explainer',
        styleId,
        aspectRatio,
        aiScriptEngine: aiStoryboard.ok ? formatWhiteLabelAiEngine(aiStoryboard.provider) : 'Imperial Code-Motion Engine',
        voiceEngine: rendered.mode === 'ffmpeg_kinetic_scene_voice_foley_mp4' ? 'Imperial Neural Voice + 48kHz Foley' : '48kHz Procedural Foley',
        lufsTarget: -14,
        enginesConnected,
        genre: genreRouting.genreReport(routed, { cardLayout: genre.cardLayout, bgm: genre.bgm }),
      };
      const created = await prisma.videoStudioProject.create({
        data: {
          projectId: project.id,
          title: (aiStoryboard.ok ? aiStoryboard.title : topic).slice(0, 120),
          mode: 'explainer',
          formatTemplate: styleId,
          funnelStage: 'MOFU',
          scriptText,
          transcriptJson: JSON.stringify(transcript),
          brollJson: '[]',
          captionStyle: genre.captions.preset || 'cyber_cyan',
          aspectRatio,
          isAiGenerated: true,
          status: 'ready',
          outputUrl: copied.url,
          metadataJson: JSON.stringify({
            videoPipeline: { pipelineStatus: 'ready', setupMode: 'explainer', version: 1 },
            explainer: { styleId, captureMode: rendered.mode, resolution: rendered.resolution, lufsTarget: -14 },
            presetReport,
          }),
        },
      });
      await prisma.mediaAsset.create({
        data: {
          projectId: project.id,
          name: `${(aiStoryboard.ok ? aiStoryboard.title : topic).slice(0, 80)} (Motion Explainer)`,
          url: copied.url,
          assetType: 'video',
          mimeType: 'video/mp4',
          tags: JSON.stringify(['explainer', styleId, 'code-motion', 'foley-14lufs']),
          sizeBytes: rendered.outputs.mp4SizeBytes || null,
        },
      });
      return res.json({
        ok: true,
        mode,
        presetReport,
        rendered: {
          ok: true,
          path: mp4Path,
          sizeBytes: rendered.outputs.mp4SizeBytes,
          durationSec: rendered.durationSec,
          resolution: rendered.resolution,
          captureMode: rendered.mode,
          voiceEngine: presetReport.voiceEngine,
          note: rendered.note,
        },
        project: projectView(created),
        outputUrl: copied.url,
      });
    }

    // Default: Tab 1 — Imperial Video Studio ★ (Gemini + 5-Agent Director + Genre/Format Presets + Sovereign Voice + 7/7 Pass)
    const durationSec = Math.max(15, Math.min(180, Number(b.durationSec) || 85));
    const genreId = String(b.genreId || '').trim();
    const formatId = String(b.formatId || b.formatTemplate || 'auto').trim();
    const aspectRatio = ['9:16', '16:9', '1:1', '4:5'].includes(String(b.aspectRatio)) ? String(b.aspectRatio) : '9:16';
    const requestedCaptionStyle = ['imperial_gold', 'cyber_cyan', 'clean_minimal', 'crimson_bold', 'emerald_pop'].includes(String(b.captionStyle || ''))
      ? String(b.captionStyle)
      : '';
    const requestedVoiceId = ['v_imperial_pro', 'v_creator_bright', 'v_consultant_clear', 'v_narrator_doc', 'v_spanish_host', 'v_french_host'].includes(String(b.voiceId || ''))
      ? String(b.voiceId)
      : '';

    report("Directing script, beats & visual queries (Imperial A-Roll)…", 22);
    const plan = await planTab1StudioProduction({
      topic,
      durationSec,
      genreId,
      formatId,
      aspectRatio,
      brandDna,
      sourceText: source ? source.text : '',
      formatCard: (b.formatCard === true || (b.formatCard !== false && !!b.templateId)) && aspectRatio === '9:16' && !b.scriptText && !!require('@si/core/src/videoFormats/plan').cardKey(formatId),
    });
    const routed = { genre: genreRouting.registry.getGenre('script', plan.genrePreset.genreRef?.id || plan.genrePreset.id), source: plan.genreSource || 'selected', requested: plan.requestedGenre };
    const genre = routed.genre;
    const studioMusic = genre ? genreRouting.musicFor(genre, !!plan.genrePreset.useMusic) : {
      musicId: !plan.genrePreset.useMusic ? 'none' : require('@si/core/src/videoVariety/recipe').isVarietyEnabled(b.variety)
        ? require('@si/core/src/videoVariety/beats').bedForMood(require('@si/core/src/videoVariety/recipe').detectMood(topic, plan.genrePreset.id || '', plan.scriptText || '')[0])
        : 'soft-pad',
      musicVolume: plan.genrePreset.useMusic ? 0.14 : 0,
    };
    const scriptText = String(b.scriptText || '').trim() || plan.scriptText;
    const transcript = buildTranscriptFromScript(scriptText);
    const broll = autoMatchBrollFromTranscript(transcript, plan.title || '');
    const presetReport = {
      mode: 'script',
      targetDurationSec: durationSec,
      genreId: plan.genrePreset.id,
      genreLabel: plan.genrePreset.label,
      formatKey: plan.formatPreset.key,
      formatLabel: plan.formatPreset.card ? require('@si/core/src/videoFormats/plan').cardLabel(plan.formatPreset.key) : plan.formatPreset.label,
      aspectRatio,
      captionStyle: requestedCaptionStyle || plan.genrePreset.captionStyle || 'imperial_gold',
      voiceId: requestedVoiceId || plan.genrePreset.voiceId || 'v_imperial_pro',
      aiScriptEngine: formatWhiteLabelAiEngine(plan.aiProvider),
      originalityScore: plan.originality?.originalityScore ?? null,
      universalScore: plan.originality?.universalScore ?? null,
      platformsPassed: plan.originality?.platformsPassed ?? null,
      cinemaVideoPrompt: plan.grokVideoPrompt,
      musicEnabled: plan.genrePreset.useMusic,
      lufsTarget: -14,
      enginesConnected,
      genre: genreRouting.genreReport(routed, { musicId: studioMusic.musicId }),
    };

    const created = await prisma.videoStudioProject.create({
      data: {
        projectId: project.id,
        title: (plan.title || topic).slice(0, 120),
        mode: 'script',
        formatTemplate: plan.formatPreset.label,
        funnelStage: 'TOFU',
        scriptText,
        transcriptJson: JSON.stringify(transcript),
        brollJson: JSON.stringify(broll),
        captionStyle: requestedCaptionStyle || plan.genrePreset.captionStyle || 'imperial_gold',
        voiceId: requestedVoiceId || plan.genrePreset.voiceId || 'v_imperial_pro',
        aspectRatio,
        isAiGenerated: true,
        status: 'draft',
        metadataJson: JSON.stringify({
          videoPipeline: { pipelineStatus: 'editing', setupMode: 'script', version: 1 },
          topic,
          studioSpec: {
            targetDurationSec: durationSec,
            genreId: plan.genrePreset.id,
            formatId: plan.formatPreset.key,
            templateId: b.templateId || null,
          },
          genrePreset: plan.genrePreset,
          formatPreset: plan.formatPreset,
          beats: plan.beats,
          visualQueries: plan.visualQueries,
          presetReport,
          musicId: studioMusic.musicId,
          musicVolume: studioMusic.musicVolume,
          burnTitle: true,
          captionStyleChosen: Boolean(requestedCaptionStyle),
          ...(b.variety !== undefined ? { variety: b.variety } : {}),
        }),
      },
    });
    report("Synthesizing Sovereign Neural Voice, zero-repeat HD B-roll & mastering -14 LUFS MP4…", 34);
    const outcome = await completeLabRender(project, created, report);
    return res.status(outcome.status).json({
      ...outcome.body,
      mode: 'script',
      presetReport: {
        ...presetReport,
        voiceEngine: formatWhiteLabelVoiceEngine(outcome.body?.rendered?.voiceEngine),
        footageProviders: outcome.body?.rendered?.footageProviders || [],
        footageClipsCount: outcome.body?.rendered?.footageClipsCount || 0,
        mediaSummary: outcome.body?.rendered?.mediaSummary || null,
        mediaBudget: outcome.body?.rendered?.media?.budget || null,
      },
      outputUrl: outcome.body?.project?.outputUrl || null,
    });

  return { status: statusCode, body: payload || { ok: false, error: "No response produced." } };
}

router.post('/video/produce-mode', async (req, res) => {
  try {
    const project = await getProject(req);
    const b = req.body || {};
    const topic = String(b.topic || b.title || b.sourceUrl || '').trim();
    if (!topic) return res.status(400).json({ ok: false, error: 'Enter a topic first to generate your video.' });
    const wantAsync = b.async === true || req.query?.async === '1' || req.query?.async === 'true';
    if (wantAsync) {
      pruneProduceModeJobs();
      const jobId = 'prod_' + (typeof crypto.randomUUID === 'function' ? crypto.randomUUID().replace(/-/g, '').slice(0, 16) : Date.now().toString(36));
      const job = {
        id: jobId,
        projectId: project.id,
        orgId: project.organizationId,
        mode: String(b.mode || 'script').trim().toLowerCase(),
        topic,
        status: 'queued',
        progress: 5,
        stage: 'Queued for Imperial Video Studio production…',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        httpStatus: 202,
        error: null,
        result: null,
      };
      PRODUCE_MODE_JOBS.set(jobId, job);
      setImmediate(async () => {
        job.status = 'running';
        job.updatedAt = Date.now();
        try {
          const outcome = await runProduceModeJob({
            project,
            body: b,
            onStage: (stage, progress) => {
              job.stage = stage;
              if (typeof progress === 'number') job.progress = progress;
              job.updatedAt = Date.now();
            },
          });
          job.httpStatus = outcome.status;
          job.result = outcome.body;
          if (outcome.status >= 400 || outcome.body?.ok === false) {
            job.status = 'failed';
            job.error = outcome.body?.error || 'Video studio render failed.';
          } else {
            job.status = 'completed';
            job.progress = 100;
            job.stage = 'Video rendered and mastered to -14 LUFS.';
          }
        } catch (err) {
          job.status = 'failed';
          job.httpStatus = 500;
          job.error = err?.message || 'Video studio render failed.';
        } finally {
          job.updatedAt = Date.now();
        }
      });
      return res.status(202).json({
        ok: true,
        async: true,
        jobId,
        status: job.status,
        progress: job.progress,
        stage: job.stage,
      });
    }
    const outcome = await runProduceModeJob({ project, body: b });
    return res.status(outcome.status).json(outcome.body);
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(500).json({ ok: false, error: e.message });
  }
});

router.get('/video/produce-mode/jobs/:jobId', async (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  try {
    const project = await getProject(req);
    const job = PRODUCE_MODE_JOBS.get(String(req.params.jobId || ''));
    if (!job || (job.projectId !== project.id && job.orgId !== project.organizationId)) {
      return res.status(404).json({ ok: false, error: 'Video production job not found or expired.' });
    }
    const now = Date.now();
    const elapsedSec = Math.max(0, Math.round((now - job.createdAt) / 1000));
    const idleSec = Math.max(0, Math.round((now - job.updatedAt) / 1000));
    return res.json({
      ok: true,
      job: {
        id: job.id,
        status: job.status,
        progress: job.progress,
        stage: job.stage,
        mode: job.mode,
        topic: job.topic,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
        elapsedSec,
        stale: (job.status === 'running' || job.status === 'queued') && idleSec > 180,
        httpStatus: job.httpStatus,
        error: job.error,
        result: job.status === 'completed' || job.status === 'failed' ? job.result : null,
      },
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

module.exports = router;
module.exports.completeLabRender = completeLabRender;
module.exports.runProduceModeJob = runProduceModeJob;
module.exports.PRODUCE_MODE_JOBS = PRODUCE_MODE_JOBS;
