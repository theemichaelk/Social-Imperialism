const CLIENT_SUGGESTIONS = [
  {
    id: 'client-post',
    prompt: 'Create a post draft about our summer sale',
    intent: 'create_post_draft',
  },
  {
    id: 'client-campaign',
    prompt: 'Launch a campaign called Spring Launch',
    intent: 'create_campaign',
  },
  {
    id: 'client-video',
    prompt: 'Generate a video script about customer success',
    intent: 'create_video_idea',
  },
  {
    id: 'client-schedule',
    prompt: 'Schedule a post for tomorrow about our new product',
    intent: 'schedule_post',
  },
  {
    id: 'client-lead',
    prompt: 'Create a lead named Jordan Lee with email jordan@example.com',
    intent: 'create_lead',
  },
  {
    id: 'client-brand',
    prompt: 'Create a brand profile called Northwind Coffee',
    intent: 'create_brand',
  },
  {
    id: 'client-hub',
    prompt: 'Generate content hub ideas for this week\'s campaign',
    intent: 'content_hub_generate',
  },
  {
    id: 'client-audit',
    prompt: 'Run an analytics summary for this brand',
    intent: 'audit_summary',
  },
];

const ADMIN_SUGGESTIONS = [
  {
    id: 'admin-users',
    prompt: 'Show workspace and user summary',
    intent: 'workspace_summary',
  },
  {
    id: 'admin-health',
    prompt: 'Check system health and THEE_MICHAEL Security Control status',
    intent: 'system_health',
  },
  {
    id: 'admin-broadcast',
    prompt: 'Broadcast an admin campaign update to the workspace',
    intent: 'admin_broadcast',
  },
  ...CLIENT_SUGGESTIONS,
];

function suggestionsForRole(role) {
  const admin = String(role || '').toLowerCase() === 'admin';
  return {
    role: admin ? 'admin' : 'client',
    suggestions: admin ? ADMIN_SUGGESTIONS : CLIENT_SUGGESTIONS,
  };
}

module.exports = {
  CLIENT_SUGGESTIONS,
  ADMIN_SUGGESTIONS,
  suggestionsForRole,
};
