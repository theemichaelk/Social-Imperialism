const express = require('express');
const multer = require('multer');
const { prisma } = require('@si/db');
const { isAdminEmail } = require('../subscriptionAccess');
const { parseVoiceIntent } = require('../voice/intentParser');
const { suggestionsForRole } = require('../voice/suggestions');
const { transcribeAudio } = require('../voice/transcribe');
const { createPrismaVoiceStore } = require('../voice/prismaStore');
const { runVoiceCommand } = require('../voice/executor');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
});

function resolveRole(user) {
  return isAdminEmail(user?.email) ? 'admin' : 'client';
}

function createVoiceRouter(options = {}) {
  const router = express.Router();
  const getStore = options.getStore || (() => createPrismaVoiceStore(prisma));

  router.get('/suggestions', (req, res) => {
    const role = resolveRole(req.user);
    res.json({
      success: true,
      ...suggestionsForRole(role),
    });
  });

  router.post('/transcribe', upload.single('audio'), async (req, res) => {
    try {
      const result = await transcribeAudio({ body: req.body || {}, file: req.file });
      const status = result.success ? 200 : (result.code === 'AUDIO_REQUIRED' ? 400 : 200);
      res.status(status).json(result);
    } catch (e) {
      res.status(500).json({
        success: false,
        fallback: true,
        error: e.message || 'Transcription failed',
      });
    }
  });

  router.post('/command', async (req, res) => {
    try {
      const transcript = String(req.body?.transcript || req.body?.text || '').trim();
      if (!transcript) {
        return res.status(400).json({ error: 'transcript required', code: 'TRANSCRIPT_REQUIRED' });
      }
      const dryRun = req.body?.dryRun === true || req.body?.preview === true;
      const role = resolveRole(req.user);
      const store = getStore();
      const payload = await runVoiceCommand({
        transcript,
        dryRun,
        store,
        user: req.user,
        projectId: req.body?.projectId || req.headers['x-project-id'],
        role,
      });
      res.json(payload);
    } catch (e) {
      const status = e.status || 500;
      res.status(status).json({
        success: false,
        error: e.message || 'Voice command failed',
        code: e.code || 'VOICE_COMMAND_FAILED',
        intent: e.intent || parseVoiceIntent(req.body?.transcript || ''),
        role: resolveRole(req.user),
      });
    }
  });

  return router;
}

const router = createVoiceRouter();
router.createVoiceRouter = createVoiceRouter;
router.resolveRole = resolveRole;

module.exports = router;
