'use strict';

const DEFAULT_SAAS_API_URL = 'https://socialimperialism.com';

function resolveDefaultApiBase(fallbackApiBase) {
  const raw = fallbackApiBase || process.env.SAAS_API_URL || process.env.API_URL || DEFAULT_SAAS_API_URL;
  return String(raw).trim().replace(/\/+$/, '') || DEFAULT_SAAS_API_URL;
}

function normalizeHttpBase(url) {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(trimmed) ? trimmed : '';
}

/**
 * Read the signed-in SaaS session from the desktop main store.
 * Returns `{ token, apiBase }` when signed in, or `null` for local-only use.
 * @param {{ getItem?: Function }} store
 * @param {string} [fallbackApiBase]
 * @returns {{ token: string, apiBase: string } | null}
 */
function getSaasSession(store, fallbackApiBase) {
  if (!store || typeof store.getItem !== 'function') return null;
  const rawToken = store.getItem('saasAuthToken');
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';
  if (!token) return null;

  const storedBase = normalizeHttpBase(store.getItem('saasApiBase'));
  const apiBase = storedBase || resolveDefaultApiBase(fallbackApiBase);
  return { token, apiBase };
}

function saveSaasSession(store, session) {
  if (!store || typeof store.setItem !== 'function') return;
  if (session?.token) store.setItem('saasAuthToken', session.token);
  if (session?.project?.id) store.setItem('saasProjectId', session.project.id);
  if (session?.user?.email) store.setItem('saasUserEmail', session.user.email);
  const apiBase = normalizeHttpBase(session?.apiBase);
  if (apiBase) store.setItem('saasApiBase', apiBase);
}

function getStoredSaasSession(store) {
  if (!store || typeof store.getItem !== 'function') {
    return { token: null, projectId: null, email: null };
  }
  return {
    token: store.getItem('saasAuthToken') || null,
    projectId: store.getItem('saasProjectId') || null,
    email: store.getItem('saasUserEmail') || null,
  };
}

function clearSaasSession(store) {
  if (!store || typeof store.removeItem !== 'function') return;
  store.removeItem('saasAuthToken');
  store.removeItem('saasProjectId');
  store.removeItem('saasUserEmail');
  store.removeItem('saasApiBase');
}

module.exports = {
  getSaasSession,
  saveSaasSession,
  getStoredSaasSession,
  clearSaasSession,
  resolveDefaultApiBase,
};
