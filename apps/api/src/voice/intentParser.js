/**
 * Deterministic natural-language parser for mobile Voice Commands.
 * Maps spoken/typed transcripts to structured intents without requiring an AI key.
 */

const ADMIN_ONLY_INTENTS = new Set([
  'workspace_summary',
  'system_health',
  'admin_broadcast',
]);

const CONFIRM_INTENTS = new Set([
  'schedule_post',
  'create_campaign',
  'create_brand',
  'admin_broadcast',
]);

function normalize(text) {
  return String(text || '')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function lower(text) {
  return normalize(text).toLowerCase();
}

function extractEmail(text) {
  const match = String(text || '').match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return match ? match[0] : '';
}

function extractQuoted(text) {
  const match = String(text || '').match(/["']([^"']{2,120})["']/);
  return match ? match[1].trim() : '';
}

function extractAfter(text, markers) {
  const src = normalize(text);
  const low = src.toLowerCase();
  for (const marker of markers) {
    const idx = low.indexOf(marker);
    if (idx >= 0) {
      const rest = src.slice(idx + marker.length).replace(/^[:\-\s]+/, '').trim();
      if (rest) return rest.replace(/[.?!]+$/, '').trim();
    }
  }
  return '';
}

function extractNamed(text, nouns) {
  const quoted = extractQuoted(text);
  if (quoted) return quoted;
  const src = normalize(text);
  const nounGroup = nouns.join('|');
  const called = src.match(new RegExp(`(?:${nounGroup})\\s+(?:called|named|titled)\\s+(.+)$`, 'i'));
  if (called) return called[1].replace(/[.?!]+$/, '').trim();
  const about = extractAfter(src, [' about ', ' for ', ' titled ', ' called ', ' named ']);
  return about;
}

function parseScheduleWhen(text) {
  const low = lower(text);
  const now = new Date();
  const at = new Date(now.getTime());
  if (/\btonight\b/.test(low)) {
    at.setHours(18, 0, 0, 0);
    if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
    return at.toISOString();
  }
  if (/\btomorrow\b/.test(low)) {
    at.setDate(at.getDate() + 1);
    at.setHours(10, 0, 0, 0);
    return at.toISOString();
  }
  if (/\bnext week\b/.test(low)) {
    at.setDate(at.getDate() + 7);
    at.setHours(10, 0, 0, 0);
    return at.toISOString();
  }
  const inHours = low.match(/\bin\s+(\d+)\s+hours?\b/);
  if (inHours) {
    at.setHours(at.getHours() + Number(inHours[1]));
    return at.toISOString();
  }
  at.setDate(at.getDate() + 1);
  at.setHours(10, 0, 0, 0);
  return at.toISOString();
}

function extractLeadName(text) {
  const named = extractAfter(text, [' named ', ' name ', ' called ', ' contact ']);
  if (named) {
    return named
      .replace(/\bwith email\b.*$/i, '')
      .replace(/\bemail\b.*$/i, '')
      .replace(extractEmail(text), '')
      .replace(/[.?!]+$/, '')
      .trim();
  }
  const lead = normalize(text).match(/\b(?:lead|contact)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/);
  return lead ? lead[1] : '';
}

function intentMeta(name) {
  return {
    name,
    adminOnly: ADMIN_ONLY_INTENTS.has(name),
    requiresConfirmation: CONFIRM_INTENTS.has(name),
  };
}

function parseVoiceIntent(transcript) {
  const text = normalize(transcript);
  const low = lower(text);
  if (!text) {
    return {
      ...intentMeta('unknown'),
      confidence: 0,
      slots: {},
      summary: 'No command was heard. Speak or type what you want created.',
    };
  }

  if (/\b(workspace|user|users|directory)\b/.test(low) && /\b(summary|summarize|overview|list|show)\b/.test(low)
    || /\bshow (all )?users\b/.test(low)
    || /\bworkspace summary\b/.test(low)) {
    return {
      ...intentMeta('workspace_summary'),
      confidence: 0.92,
      slots: {},
      summary: 'Show the workspace and user summary.',
    };
  }

  if (/\b(system health|health check|sovereign status|sovereign health|server status)\b/.test(low)
    || (/\b(health|status)\b/.test(low) && /\b(system|server|sovereign|platform)\b/.test(low))) {
    return {
      ...intentMeta('system_health'),
      confidence: 0.93,
      slots: {},
      summary: 'Check system health and THEE_MICHAEL Security Control status.',
    };
  }

  if (/\b(broadcast|announce to (the )?workspace|admin campaign)\b/.test(low)) {
    const message = extractAfter(text, [' broadcast ', ' announce ', ' saying ', ' that ']) || text;
    return {
      ...intentMeta('admin_broadcast'),
      confidence: 0.9,
      slots: { message },
      summary: `Broadcast an admin campaign update: ${message}`,
    };
  }

  if (/\b(schedule|scheduled)\b/.test(low) && /\b(post|draft|content)\b/.test(low)) {
    const topic = extractNamed(text, ['post', 'draft']) || extractAfter(text, [' about ', ' saying ']) || text;
    return {
      ...intentMeta('schedule_post'),
      confidence: 0.9,
      slots: { topic, content: topic, scheduledFor: parseScheduleWhen(text) },
      summary: `Schedule a post about ${topic}.`,
    };
  }

  if (/\b(video|reel|script)\b/.test(low) && /\b(script|idea|project|generate|create|make)\b/.test(low)) {
    const topic = extractNamed(text, ['video', 'script', 'reel', 'project']) || extractAfter(text, [' about ']) || text;
    return {
      ...intentMeta('create_video_idea'),
      confidence: 0.9,
      slots: { topic },
      summary: `Generate a video script or project idea about ${topic}.`,
    };
  }

  if (/\b(content hub|content ideas|generate content|hub generation)\b/.test(low)
    || (/\bgenerate\b/.test(low) && /\b(content|ideas)\b/.test(low) && !/\bvideo\b/.test(low))) {
    const topic = extractNamed(text, ['content', 'ideas']) || extractAfter(text, [' about ', ' for ']) || text;
    return {
      ...intentMeta('content_hub_generate'),
      confidence: 0.88,
      slots: { topic },
      summary: `Trigger Content Hub generation for ${topic}.`,
    };
  }

  if (/\b(analytics|audit|performance summary|run audit)\b/.test(low)) {
    return {
      ...intentMeta('audit_summary'),
      confidence: 0.9,
      slots: {},
      summary: 'Run an audit and analytics summary for the active brand.',
    };
  }

  if (/\b(lead|contact)\b/.test(low) && /\b(create|add|save|new)\b/.test(low)) {
    const email = extractEmail(text);
    const name = extractLeadName(text) || extractQuoted(text) || 'New lead';
    return {
      ...intentMeta('create_lead'),
      confidence: 0.9,
      slots: { name, email },
      summary: `Create a lead/contact${name ? ` named ${name}` : ''}${email ? ` (${email})` : ''}.`,
    };
  }

  if (/\b(brand|brand profile|brand group)\b/.test(low) && /\b(create|add|new|make)\b/.test(low)) {
    const name = extractNamed(text, ['brand profile', 'brand group', 'brand']) || 'New Brand';
    return {
      ...intentMeta('create_brand'),
      confidence: 0.9,
      slots: { name, brandName: name },
      summary: `Create a brand group/profile called ${name}.`,
    };
  }

  if (/\b(campaign)\b/.test(low) && /\b(create|launch|start|new|make)\b/.test(low)) {
    const name = extractNamed(text, ['campaign']) || 'Voice Campaign';
    const launch = /\blaunch\b/.test(low);
    return {
      ...intentMeta('create_campaign'),
      confidence: 0.91,
      slots: { name, launch },
      summary: `${launch ? 'Launch' : 'Create'} a campaign called ${name}.`,
    };
  }

  if (/\b(post|draft|caption)\b/.test(low) && /\b(create|draft|write|make|new|generate)\b/.test(low)
    || /\bdraft a post\b/.test(low)
    || /\bcreate a post\b/.test(low)) {
    const topic = extractNamed(text, ['post', 'draft', 'caption']) || extractAfter(text, [' about ', ' saying ']) || text;
    return {
      ...intentMeta('create_post_draft'),
      confidence: 0.9,
      slots: { topic, content: topic },
      summary: `Create a social post draft about ${topic}.`,
    };
  }

  return {
    ...intentMeta('unknown'),
    confidence: 0.2,
    slots: { raw: text },
    summary: 'Could not match that request to a create action. Try one of the example commands.',
  };
}

function isAdminOnlyIntent(name) {
  return ADMIN_ONLY_INTENTS.has(name);
}

module.exports = {
  parseVoiceIntent,
  isAdminOnlyIntent,
  ADMIN_ONLY_INTENTS,
  CONFIRM_INTENTS,
  normalize,
};
