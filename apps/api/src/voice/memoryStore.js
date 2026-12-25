/**
 * In-memory voice command store for automated tests and local dry runs
 * when Postgres is not available.
 */

function cuid(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function createMemoryVoiceStore(seed = {}) {
  const state = {
    projects: seed.projects || [{
      id: 'proj_demo',
      organizationId: 'org_demo',
      name: 'Demo Brand',
      brandName: 'Demo Brand',
      domain: 'example.com',
      isActive: true,
    }],
    campaigns: [],
    posts: [],
    leads: [],
    videoIdeas: [],
    contentIdeas: [],
    broadcasts: [],
    users: seed.users || [
      { id: 'user_admin', email: 'admin@example.com', name: 'Admin' },
      { id: 'user_client', email: 'client@example.com', name: 'Client' },
    ],
    orgs: seed.orgs || [{ id: 'org_demo', name: 'Demo Org', plan: 'growth' }],
  };

  function projectFor(orgId, projectId) {
    const list = state.projects.filter((p) => p.organizationId === orgId);
    if (projectId) {
      const match = list.find((p) => p.id === projectId);
      if (match) return match;
    }
    return list.find((p) => p.isActive) || list[0] || null;
  }

  return {
    kind: 'memory',
    state,
    async resolveProject(orgId, projectId) {
      const project = projectFor(orgId, projectId);
      if (!project) {
        const created = {
          id: cuid('proj'),
          organizationId: orgId,
          name: 'Default Campaign',
          brandName: 'My Brand',
          isActive: true,
        };
        state.projects.push(created);
        return created;
      }
      return project;
    },
    async createDraftPost({ projectId, content, topic }) {
      const post = {
        id: cuid('draft'),
        projectId,
        content: content || topic || 'Draft post',
        status: 'draft',
        scheduledFor: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      };
      state.posts.push(post);
      return post;
    },
    async createScheduledPost({ projectId, content, scheduledFor }) {
      const post = {
        id: cuid('sched'),
        projectId,
        content,
        status: 'scheduled',
        scheduledFor,
        createdAt: new Date().toISOString(),
      };
      state.posts.push(post);
      return post;
    },
    async createCampaign({ projectId, orgId, name, launch }) {
      const brand = {
        id: cuid('proj'),
        organizationId: orgId || 'org_demo',
        name,
        brandName: name,
        isActive: false,
        createdAt: new Date().toISOString(),
      };
      state.projects.push(brand);
      const campaign = {
        id: brand.id,
        campaignId: cuid('campdb'),
        projectId: brand.id,
        parentProjectId: projectId,
        name,
        status: launch ? 'running' : 'draft',
        createdAt: new Date().toISOString(),
      };
      state.campaigns.push(campaign);
      return campaign;
    },
    async createBrand({ orgId, name }) {
      const project = {
        id: cuid('proj'),
        organizationId: orgId,
        name,
        brandName: name,
        isActive: false,
        createdAt: new Date().toISOString(),
      };
      state.projects.push(project);
      return project;
    },
    async createLead({ projectId, name, email }) {
      const lead = {
        id: cuid('lead'),
        projectId,
        name: name || 'New lead',
        email: email || '',
        source: 'voice-command',
        createdAt: new Date().toISOString(),
      };
      state.leads.unshift(lead);
      return lead;
    },
    async saveVideoIdea({ projectId, topic, script }) {
      const idea = {
        id: cuid('video'),
        projectId,
        topic,
        script,
        createdAt: new Date().toISOString(),
      };
      state.videoIdeas.unshift(idea);
      return idea;
    },
    async saveContentIdea({ projectId, topic, body }) {
      const idea = {
        id: cuid('hub'),
        projectId,
        topic,
        body,
        createdAt: new Date().toISOString(),
      };
      state.contentIdeas.unshift(idea);
      return idea;
    },
    async getAnalytics({ projectId }) {
      return {
        projectId,
        drafts: state.posts.filter((p) => p.projectId === projectId && p.status === 'draft').length,
        scheduled: state.posts.filter((p) => p.projectId === projectId && p.status === 'scheduled').length,
        campaigns: state.campaigns.filter((c) => c.projectId === projectId).length,
        leads: state.leads.filter((l) => l.projectId === projectId).length,
      };
    },
    async getWorkspaceSummary() {
      return {
        userCount: state.users.length,
        orgCount: state.orgs.length,
        projectCount: state.projects.length,
        users: state.users.map((u) => ({ id: u.id, email: u.email, name: u.name })),
      };
    },
    async getSystemHealth() {
      return {
        ok: true,
        db: 'memory',
        uptime: process.uptime(),
        sovereign: { status: 'memory-store', pending: 0 },
      };
    },
    async saveBroadcast({ orgId, message, userId }) {
      const row = {
        id: cuid('bcast'),
        orgId,
        message,
        userId,
        createdAt: new Date().toISOString(),
      };
      state.broadcasts.unshift(row);
      return row;
    },
  };
}

module.exports = { createMemoryVoiceStore };
