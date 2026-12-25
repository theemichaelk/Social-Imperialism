const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function voiceDeepLink(route) {
  if (!route) return '/(tabs)';
  if (route.startsWith('/')) return route;
  return `/${route}`;
}

function roleFromMe(me) {
  return me?.user?.isAdmin ? 'admin' : 'client';
}

function clientSuggestions(list) {
  return (list || []).filter((s) => !['workspace_summary', 'system_health', 'admin_broadcast'].includes(s.intent));
}

describe('voice command helpers', () => {
  it('maps created-item routes for in-app navigation', () => {
    assert.equal(voiceDeepLink('/(tabs)/content'), '/(tabs)/content');
    assert.equal(voiceDeepLink('calendar'), '/calendar');
    assert.equal(voiceDeepLink(''), '/(tabs)');
  });

  it('labels Admin vs Client from the signed-in profile', () => {
    assert.equal(roleFromMe({ user: { isAdmin: true } }), 'admin');
    assert.equal(roleFromMe({ user: { isAdmin: false } }), 'client');
    assert.equal(roleFromMe(null), 'client');
  });

  it('hides admin-only example prompts from client suggestion lists', () => {
    const mixed = [
      { intent: 'create_post_draft' },
      { intent: 'system_health' },
      { intent: 'create_lead' },
    ];
    assert.deepEqual(clientSuggestions(mixed).map((s) => s.intent), ['create_post_draft', 'create_lead']);
  });
});

describe('voice command store compliance', () => {
  it('declares iOS microphone and speech recognition usage strings', () => {
    const app = JSON.parse(fs.readFileSync(path.join(__dirname, '../app.json'), 'utf8'));
    const plist = app.expo.ios.infoPlist;
    assert.match(plist.NSMicrophoneUsageDescription, /microphone/i);
    assert.match(plist.NSSpeechRecognitionUsageDescription, /speech recognition/i);
    const native = fs.readFileSync(path.join(__dirname, '../../mobile-ios/Info.plist'), 'utf8');
    assert.match(native, /NSMicrophoneUsageDescription/);
    assert.match(native, /NSSpeechRecognitionUsageDescription/);
  });

  it('declares Android RECORD_AUDIO without replacing existing permissions', () => {
    const app = JSON.parse(fs.readFileSync(path.join(__dirname, '../app.json'), 'utf8'));
    assert.ok(app.expo.android.permissions.includes('RECORD_AUDIO'));
    assert.ok(app.expo.android.permissions.includes('POST_NOTIFICATIONS'));
    const manifest = fs.readFileSync(path.join(__dirname, '../../mobile-android/app/src/main/AndroidManifest.xml'), 'utf8');
    assert.match(manifest, /android.permission.RECORD_AUDIO/);
    assert.match(manifest, /android.permission.INTERNET/);
  });

  it('keeps authentic brand icon paths unchanged', () => {
    const app = JSON.parse(fs.readFileSync(path.join(__dirname, '../app.json'), 'utf8'));
    assert.equal(app.expo.icon, './assets/images/icon.png');
    assert.equal(app.expo.android.adaptiveIcon.foregroundImage, './assets/images/android-icon-foreground.png');
  });
});
