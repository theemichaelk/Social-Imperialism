'use strict';
// Companion service worker: keeps no page data; clears transient capture cache on install.
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.session && chrome.storage.session.clear && chrome.storage.session.clear();
});
