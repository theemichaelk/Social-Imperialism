const { parseVoiceIntent, isAdminOnlyIntent } = require('./intentParser');

const DEEP_LINKS = {
  create_post_draft: '/(tabs)/content',
  create_campaign: '/campaigns',
  create_video_idea: '/video',
  schedule_post: '/calendar',
  create_lead: '/analytics',
  create_brand: '/campaigns',
  content_hub_generate: '/(tabs)/content',
  audit_summary: '/analytics',
  workspace_summary: '/settings',
  system_health: '/settings',
  admin_broadcast: '/(tabs)/more',
};

function draftCopy(topic, brandName) {
  const subject = topic || 'this campaign';
  const brand = brandName || 'our brand';
  return `${brand}: ${subject}. Clear, helpful, and ready for review before publishing.`;
}

function videoScript(topic, brandName) {
  const subject = topic || 'the campaign';
  const brand = brandName || 'the brand';
  return [
    `HOOK: Stop scrolling — ${brand} has a faster way to win attention.`,
    `BEAT 1: Name the problem your audience feels around ${subject}.`,
    `BEAT 2: Show the ${brand} approach in one concrete example.`,
    `BEAT 3: Proof, offer, and a single call to action.`,
    'CTA: Follow for the next breakdown, or visit the brand site.',
  ].join('\n');
}

function planFor(intent, project) {
  const brand = project?.brandName || project?.name || 'the active brand';
  const steps = {
    create_post_draft: [`Create a draft post in ${brand}`, 'Save it for review in Content'],
    create_campaign: [`Create campaign "${intent.slots.name}"`, intent.slots.launch ? 'Mark the campaign running' : 'Leave the campaign in draft'],
    create_video_idea: [`Write a video script about ${intent.slots.topic}`, 'Save the idea in Video Studio'],
    schedule_post: [`Create scheduled post copy`, `Queue it for ${intent.slots.scheduledFor}`],
    create_lead: [`Save lead ${intent.slots.name || 'contact'}`, 'Add it to campaign leads'],
    create_brand: [`Create brand profile "${intent.slots.name}"`, 'Keep existing brands unchanged'],
    content_hub_generate: [`Generate Content Hub copy for ${intent.slots.topic}`, 'Save a draft for review'],
    audit_summary: ['Read campaign drafts, schedules, campaigns, and leads', 'Return a human-readable summary'],
    workspace_summary: ['Count users, workspaces, and brands', 'Return the admin directory snapshot'],
    system_health: ['Check API database health', 'Report THEE_MICHAEL Security Control status'],
    admin_broadcast: ['Save an admin campaign broadcast', 'Make it available to the workspace'],
    unknown: ['Ask the user to rephrase using an example command'],
  };
  return {
    title: intent.summary,
    steps: steps[intent.name] || steps.unknown,
    brand,
  };
}

async function executeIntent({ intent, store, user, project, dryRun }) {
  const brandName = project?.brandName || project?.name || 'Social Imperialism';
  const deepLink = DEEP_LINKS[intent.name] || '/(tabs)';

  if (intent.name === 'unknown') {
    const err = new Error(intent.summary);
    err.status = 400;
    err.code = 'UNKNOWN_INTENT';
    throw err;
  }

  if (dryRun) {
    return {
      id: null,
      type: intent.name,
      summary: `Preview only: ${intent.summary}`,
      deepLink,
      preview: true,
    };
  }

  switch (intent.name) {
    case 'create_post_draft': {
      const content = draftCopy(intent.slots.topic || intent.slots.content, brandName);
      const post = await store.createDraftPost({ projectId: project.id, content, topic: intent.slots.topic });
      return {
        id: post.id,
        type: 'draft_post',
        summary: `Created a post draft for ${brandName}.`,
        deepLink,
        record: post,
      };
    }
    case 'create_campaign': {
      const campaign = await store.createCampaign({
        projectId: project.id,
        orgId: user.orgId,
        name: intent.slots.name || 'Voice Campaign',
        launch: !!intent.slots.launch,
      });
      return {
        id: campaign.id,
        type: 'campaign',
        summary: `${intent.slots.launch ? 'Launched' : 'Created'} campaign "${campaign.name}".`,
        deepLink,
        record: campaign,
      };
    }
    case 'create_video_idea': {
      const script = videoScript(intent.slots.topic, brandName);
      const idea = await store.saveVideoIdea({ projectId: project.id, topic: intent.slots.topic, script });
      return {
        id: idea.id,
        type: 'video_idea',
        summary: `Saved a video script idea for ${brandName}.`,
        deepLink,
        record: idea,
      };
    }
    case 'schedule_post': {
      const content = draftCopy(intent.slots.topic || intent.slots.content, brandName);
      const post = await store.createScheduledPost({
        projectId: project.id,
        content,
        scheduledFor: intent.slots.scheduledFor,
      });
      return {
        id: post.id,
        type: 'scheduled_post',
        summary: `Scheduled a post for ${brandName}.`,
        deepLink,
        record: post,
      };
    }
    case 'create_lead': {
      const lead = await store.createLead({
        projectId: project.id,
        name: intent.slots.name,
        email: intent.slots.email,
      });
      return {
        id: lead.id,
        type: 'lead',
        summary: `Created lead ${lead.name}${lead.email ? ` (${lead.email})` : ''}.`,
        deepLink,
        record: lead,
      };
    }
    case 'create_brand': {
      const brand = await store.createBrand({ orgId: user.orgId, name: intent.slots.name || 'New Brand' });
      return {
        id: brand.id,
        type: 'brand',
        summary: `Created brand profile "${brand.brandName || brand.name}".`,
        deepLink,
        record: brand,
      };
    }
    case 'content_hub_generate': {
      const body = draftCopy(intent.slots.topic, brandName);
      const idea = await store.saveContentIdea({ projectId: project.id, topic: intent.slots.topic, body });
      return {
        id: idea.id,
        type: 'content_hub',
        summary: `Generated Content Hub copy for ${brandName}.`,
        deepLink,
        record: idea,
      };
    }
    case 'audit_summary': {
      const analytics = await store.getAnalytics({ projectId: project.id });
      return {
        id: project.id,
        type: 'audit',
        summary: `${brandName}: ${analytics.drafts} drafts, ${analytics.scheduled} scheduled posts, ${analytics.campaigns} campaigns, ${analytics.leads} leads.`,
        deepLink,
        record: analytics,
      };
    }
    case 'workspace_summary': {
      const summary = await store.getWorkspaceSummary();
      return {
        id: user.orgId,
        type: 'workspace_summary',
        summary: `Workspace snapshot: ${summary.userCount} users, ${summary.orgCount} workspaces, ${summary.projectCount} brands.`,
        deepLink,
        record: summary,
      };
    }
    case 'system_health': {
      const health = await store.getSystemHealth();
      return {
        id: 'system',
        type: 'system_health',
        summary: health.ok
          ? `System health is OK. Database ${health.db}. THEE_MICHAEL Security Control is active.`
          : `System health needs attention. Database ${health.db}.`,
        deepLink,
        record: health,
      };
    }
    case 'admin_broadcast': {
      const row = await store.saveBroadcast({
        orgId: user.orgId,
        message: intent.slots.message,
        userId: user.userId,
      });
      return {
        id: row.id,
        type: 'broadcast',
        summary: 'Saved the admin campaign broadcast for this workspace.',
        deepLink,
        record: row,
      };
    }
    default: {
      const err = new Error('Unsupported voice intent.');
      err.status = 400;
      throw err;
    }
  }
}

async function runVoiceCommand({
  transcript,
  dryRun = false,
  store,
  user,
  projectId,
  role,
}) {
  const intent = parseVoiceIntent(transcript);
  const resolvedRole = role === 'admin' ? 'admin' : 'client';

  if (isAdminOnlyIntent(intent.name) && resolvedRole !== 'admin') {
    const err = new Error('This voice command is limited to administrators.');
    err.status = 403;
    err.code = 'ROLE_FORBIDDEN';
    err.intent = intent;
    throw err;
  }

  const project = await store.resolveProject(user.orgId, projectId);
  const plan = planFor(intent, project);
  const result = await executeIntent({
    intent,
    store,
    user,
    project,
    dryRun: !!dryRun,
  });

  return {
    success: true,
    dryRun: !!dryRun,
    role: resolvedRole,
    transcript: String(transcript || '').trim(),
    intent,
    plan,
    requiresConfirmation: !!intent.requiresConfirmation,
    result,
    createdId: result.id,
    summary: result.summary,
    deepLink: result.deepLink,
  };
}

module.exports = {
  runVoiceCommand,
  executeIntent,
  planFor,
  DEEP_LINKS,
};
