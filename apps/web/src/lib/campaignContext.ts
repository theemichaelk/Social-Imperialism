/** Fired when the user switches the active workspace campaign. */
export const SI_CAMPAIGN_CHANGED = 'si-campaign-changed';
export const ACTIVE_CAMPAIGN_STORAGE_KEY = 'siActiveCampaignId';

export function getStoredActiveCampaignId(): string {
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem(ACTIVE_CAMPAIGN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredActiveCampaignId(campaignId: string) {
  if (typeof window === 'undefined' || !campaignId) return;
  try {
    localStorage.setItem(ACTIVE_CAMPAIGN_STORAGE_KEY, campaignId);
  } catch {
    /* ignore */
  }
}

export function dispatchCampaignChanged(campaignId: string) {
  if (typeof window === 'undefined') return;
  setStoredActiveCampaignId(campaignId);
  window.dispatchEvent(new CustomEvent(SI_CAMPAIGN_CHANGED, { detail: { campaignId } }));
}
