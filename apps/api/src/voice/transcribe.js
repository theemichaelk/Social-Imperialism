/**
 * Server-side speech-to-text for mobile Voice Commands.
 * Uses a configured transcription provider when present; otherwise returns a
 * clear fallback so the app can keep device-side STT / typed transcripts.
 */

function decodeAudioPayload(body = {}) {
  if (body.audioBase64 && typeof body.audioBase64 === 'string') {
    const raw = body.audioBase64.replace(/^data:[^;]+;base64,/, '');
    return {
      buffer: Buffer.from(raw, 'base64'),
      mimeType: body.mimeType || body.mime || 'audio/m4a',
      filename: body.filename || 'voice-command.m4a',
    };
  }
  return null;
}

function configuredProvider() {
  if (process.env.OPENAI_API_KEY) return 'openai';
  if (process.env.GROQ_API_KEY) return 'groq';
  if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) return 'gemini';
  return null;
}

async function transcribeWithOpenAI(audio, apiKey, baseUrl) {
  const form = new FormData();
  const blob = new Blob([audio.buffer], { type: audio.mimeType || 'audio/m4a' });
  form.append('file', blob, audio.filename || 'voice-command.m4a');
  form.append('model', process.env.VOICE_TRANSCRIBE_MODEL || 'whisper-1');
  const res = await fetch(`${baseUrl}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error?.message || json.error || `Transcription failed (${res.status})`);
  }
  return String(json.text || '').trim();
}

async function transcribeWithGemini(audio, apiKey) {
  const model = process.env.VOICE_TRANSCRIBE_MODEL || 'gemini-2.0-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{
        parts: [
          { text: 'Transcribe this audio clip to plain text. Return only the transcript.' },
          {
            inline_data: {
              mime_type: audio.mimeType || 'audio/m4a',
              data: audio.buffer.toString('base64'),
            },
          },
        ],
      }],
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error?.message || `Gemini transcription failed (${res.status})`);
  }
  const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text).filter(Boolean).join(' ').trim();
  return text || '';
}

async function transcribeAudio({ body, file }) {
  if (body?.transcript && String(body.transcript).trim()) {
    return {
      success: true,
      transcript: String(body.transcript).trim(),
      provider: 'client',
      fallback: false,
    };
  }

  let audio = null;
  if (file?.buffer?.length) {
    audio = {
      buffer: file.buffer,
      mimeType: file.mimetype || 'audio/m4a',
      filename: file.originalname || 'voice-command.m4a',
    };
  } else {
    audio = decodeAudioPayload(body);
  }

  if (!audio || !audio.buffer?.length) {
    return {
      success: false,
      transcript: '',
      provider: null,
      fallback: true,
      error: 'No audio clip was uploaded. Record a clip, or type/edit the transcript and run the command.',
      code: 'AUDIO_REQUIRED',
    };
  }

  const provider = configuredProvider();
  if (!provider) {
    return {
      success: false,
      transcript: '',
      provider: null,
      fallback: true,
      error: 'Speech-to-text is not configured on the server. Use on-device speech recognition, or type the command and tap Run.',
      code: 'TRANSCRIBE_FALLBACK',
      hint: 'Set OPENAI_API_KEY, GROQ_API_KEY, or GEMINI_API_KEY to enable server transcription.',
    };
  }

  try {
    let transcript = '';
    if (provider === 'openai') {
      transcript = await transcribeWithOpenAI(audio, process.env.OPENAI_API_KEY, 'https://api.openai.com/v1');
    } else if (provider === 'groq') {
      transcript = await transcribeWithOpenAI(audio, process.env.GROQ_API_KEY, 'https://api.groq.com/openai/v1');
    } else {
      transcript = await transcribeWithGemini(audio, process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
    }
    if (!transcript) {
      return {
        success: false,
        transcript: '',
        provider,
        fallback: true,
        error: 'The transcription provider returned an empty transcript. Edit the text and run the command.',
        code: 'EMPTY_TRANSCRIPT',
      };
    }
    return { success: true, transcript, provider, fallback: false };
  } catch (e) {
    return {
      success: false,
      transcript: '',
      provider,
      fallback: true,
      error: e.message || 'Transcription failed. Type the command and tap Run.',
      code: 'TRANSCRIBE_FAILED',
    };
  }
}

module.exports = {
  transcribeAudio,
  decodeAudioPayload,
  configuredProvider,
};
