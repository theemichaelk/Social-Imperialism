const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const sheetSvc = require('../apps/desktop/services/sheetLinkAutomation');
const { registerSheetLinkAutomationHandlers } = require('../apps/desktop/services/sheetLinkAutomationIpc');

function createMemoryStore(initial = {}) {
  const map = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

// Minimal valid ZIP builder to test real .xlsx OOXML parsing with zero external deps
function buildZip(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const rawBuf = Buffer.from(content, 'utf8');
    const compBuf = zlib.deflateRawSync(rawBuf);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt32LE(compBuf.length, 18);
    local.writeUInt32LE(rawBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(compBuf.length, 20);
    central.writeUInt32LE(rawBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    localParts.push(local, compBuf);
    centralParts.push(central);
    offset += local.length + compBuf.length;
  }

  const cdBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

test('SSRF protection blocks dangerous protocols and private/loopback hosts', () => {
  const blocked = [
    'file:///etc/passwd',
    'javascript:alert(1)',
    'http://localhost:3000/secret',
    'http://127.0.0.1/admin',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.5/internal',
    'http://192.168.1.10/router',
    'http://172.16.0.2/private',
    'http://[::1]/loopback',
    'http://[::ffff:127.0.0.1]/mapped',
    'http://2130706433/decimal-loopback',
    'https://user:pass@example.com/creds',
  ];
  for (const url of blocked) {
    assert.equal(sheetSvc.validateSafeHttpUrl(url).ok, false, `Should block ${url}`);
  }
  assert.equal(sheetSvc.validateSafeHttpUrl('https://example.com/news/ai-trends').ok, true);
  assert.equal(sheetSvc.validateSafeHttpUrl('http://blog.example.org/post?id=42').ok, true);
});

test('Google Sheets URL normalization extracts ID, GID, and CSV/API URLs', () => {
  const r1 = sheetSvc.normalizeGoogleSheetUrl('https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit#gid=987654');
  assert.equal(r1.isGoogleSheet, true);
  assert.equal(r1.sheetId, '1AbCdEfGhIjKlMnOpQrStUvWxYz');
  assert.equal(r1.gid, '987654');
  assert.equal(r1.csvUrl, 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/export?format=csv&gid=987654');

  const r2 = sheetSvc.normalizeGoogleSheetUrl('https://docs.google.com/spreadsheets/d/SHEET123/edit', 'LinksTab');
  assert.equal(r2.csvUrl, 'https://docs.google.com/spreadsheets/d/SHEET123/export?format=csv&sheet=LinksTab');
  assert.ok(r2.apiUrl.includes('sheets.googleapis.com/v4/spreadsheets/SHEET123/values/'));
});

test('CSV parser handles RFC-4180 quoted commas, escaped quotes, and link dedup', () => {
  const csv = [
    'Title,Article URL,Notes',
    '"AI, Robotics & Scale",https://example.com/a?utm_source=twitter,"Focus on ""ROI"""',
    'Duplicate UTM,https://example.com/a/?utm_medium=email,Should dedup',
    'Blocked SSRF,http://127.0.0.1/secret,Must skip',
    'Second Article,https://example.org/b,Great angle',
  ].join('\r\n');

  const rows = sheetSvc.parseCsvText(csv);
  assert.equal(rows.length, 5);
  assert.equal(rows[1][0], 'AI, Robotics & Scale');
  assert.equal(rows[1][2], 'Focus on "ROI"');

  const extracted = sheetSvc.extractLinksFromRows(rows);
  assert.equal(extracted.detectedUrlColumn, 'Article URL');
  assert.equal(extracted.links.length, 2);
  assert.equal(extracted.skippedInvalid.length, 1);
  assert.equal(extracted.links[0].url, 'https://example.com/a?utm_source=twitter');
  assert.equal(extracted.links[1].url, 'https://example.org/b');
});

test('Native XLSX parser reads compressed OOXML workbook, shared strings, and links', async () => {
  const xlsxBuf = buildZip({
    'xl/workbook.xml': `<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="CampaignLinks" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0"?><Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/sharedStrings.xml': `<?xml version="1.0"?><sst><si><t>Topic</t></si><si><t>Link</t></si><si><t>Cloud Growth</t></si><si><t>https://news.example.com/cloud-2026</t></si></sst>`,
    'xl/worksheets/sheet1.xml': `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c></row></sheetData></worksheet>`,
  });

  const parsed = await sheetSvc.parseSpreadsheetBuffer(xlsxBuf, { fileName: 'links.xlsx', sheetTab: 'CampaignLinks' });
  assert.deepEqual(parsed.sheetNames, ['CampaignLinks']);
  assert.equal(parsed.rows.length, 2);
  const extracted = sheetSvc.extractLinksFromRows(parsed.rows);
  assert.equal(extracted.links.length, 1);
  assert.equal(extracted.links[0].title, 'Cloud Growth');
  assert.equal(extracted.links[0].url, 'https://news.example.com/cloud-2026');
});

test('Cadence next-run math (hourly/daily/weekly/monthly) and postTime stagger', () => {
  const base = new Date('2026-12-22T10:00:00.000Z');
  assert.equal(sheetSvc.computeNextRunAt('hourly', base), '2026-12-22T11:00:00.000Z');
  assert.equal(sheetSvc.computeNextRunAt('daily', base), '2026-12-23T10:00:00.000Z');
  assert.equal(sheetSvc.computeNextRunAt('weekly', base), '2026-12-29T10:00:00.000Z');
  assert.equal(sheetSvc.computeNextRunAt('monthly', base), '2027-01-22T10:00:00.000Z');

  assert.equal(sheetSvc.isRuleDue({ enabled: false, nextRunAt: '2020-01-01T00:00:00Z' }, base), false);
  assert.equal(sheetSvc.isRuleDue({ enabled: true, nextRunAt: '2026-12-22T09:00:00Z' }, base), true);
  assert.equal(sheetSvc.isRuleDue({ enabled: true, nextRunAt: '2026-12-22T12:00:00Z' }, base), false);

  const times = sheetSvc.computePostScheduleTimes(3, {
    now: new Date(2026, 11, 22, 8, 0, 0),
    postTime: '14:30',
    staggerMinutes: 45,
  });
  assert.equal(times.length, 3);
  const t0 = new Date(times[0]);
  const t1 = new Date(times[1]);
  assert.equal(t0.getHours(), 14);
  assert.equal(t0.getMinutes(), 30);
  assert.equal((t1.getTime() - t0.getTime()) / 60000, 45);
});

test('End-to-end runRuleNow pulls linksPerRun, deep-researches, renders real MP4, schedules posts, and deduplicates', async () => {
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'si-sheet-test-'));
  try {
    const store = createMemoryStore({
      activeCampaignId: 'camp_1',
      linkedAccounts_camp_1: [
        { id: 'acc_yt', platform: 'YouTube', name: 'Main Channel' },
        { id: 'acc_li', platform: 'LinkedIn', name: 'Founder Profile' },
      ],
    });

    const csvPayload = [
      'Title,URL,Notes',
      'Link One,https://example.com/one,Angle 1',
      'Link Two,https://example.com/two,Angle 2',
      'Link Three,https://example.com/three,Angle 3',
    ].join('\n');

    const rule = sheetSvc.saveRule(store, {
      name: 'Test Sheet Rule',
      sourceType: 'csv_upload',
      fileName: 'links.csv',
      fileBase64: Buffer.from(csvPayload, 'utf8').toString('base64'),
      frequency: 'daily',
      linksPerRun: 2,
      outputMode: 'content_and_video',
      videoAspectRatio: '9:16',
      postTime: '15:00',
      staggerMinutes: 30,
      targetAccounts: [{ accountId: 'acc_yt', platform: 'YouTube' }, { accountId: 'acc_li', platform: 'LinkedIn' }],
    });

    const mockHttpGet = async (url) => ({
      status: 200,
      finalUrl: url,
      data: `<html><head><title>Research on ${url}</title><meta name="description" content="Revenue jumped 42% in 2026."></head><body><h1>Headline for ${url}</h1><p>Companies adopting automation saw 42% faster turnaround and $150,000 in annual savings across teams.</p></body></html>`,
    });

    const res1 = await sheetSvc.runRuleNow(store, rule.id, { httpGet: mockHttpGet, outputDir: tmpOut });
    assert.equal(res1.success, true);
    assert.equal(res1.run.linksPulled, 2);
    assert.equal(res1.run.postsCreated, 4); // 2 links x 2 target accounts
    assert.equal(res1.run.results[0].videos[0].success, true);
    assert.ok(fs.existsSync(res1.run.results[0].videos[0].videoPath));

    const scheduled = JSON.parse(store.getItem('scheduled_posts'));
    assert.equal(scheduled.length, 4);
    assert.equal(scheduled[0].isVideo, true);
    assert.equal(scheduled[0].status, 'scheduled');

    // Second run should pull only the 3rd unprocessed link (dedup!)
    const res2 = await sheetSvc.runRuleNow(store, rule.id, { httpGet: mockHttpGet, outputDir: tmpOut });
    assert.equal(res2.run.linksPulled, 1);
    assert.equal(res2.run.results[0].url, 'https://example.com/three');
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
});

test('IPC handlers register cleanly and strip bulky fileBase64 on list', async () => {
  const store = createMemoryStore();
  const handlers = {};
  const ipcMain = {
    handle: (ch, fn) => { handlers[ch] = fn; },
    removeHandler: (ch) => { delete handlers[ch]; },
  };
  registerSheetLinkAutomationHandlers({ ipcMain, store });

  const saveRes = await handlers['sheet-auto-save-rule']({}, {
    name: 'IPC Rule',
    sourceType: 'csv_upload',
    fileName: 'test.csv',
    fileBase64: Buffer.from('URL\nhttps://example.com/ipc', 'utf8').toString('base64'),
  });
  assert.equal(saveRes.success, true);
  assert.equal(saveRes.rule.fileBase64, undefined);
  assert.equal(saveRes.rule.hasUploadedFile, true);

  const listRes = await handlers['sheet-auto-list-rules']({});
  assert.equal(listRes.rules.length, 1);
  assert.equal(listRes.rules[0].fileBase64, undefined);
});

test('Concurrent run guard prevents double-processing the same rule simultaneously', async () => {
  const store = createMemoryStore();
  const rule = sheetSvc.saveRule(store, {
    name: 'Mutex Rule',
    sourceType: 'csv_upload',
    fileName: 'm.csv',
    fileBase64: Buffer.from('URL\nhttps://example.com/slow', 'utf8').toString('base64'),
    outputMode: 'post_only',
  });
  const slowHttp = async (url) => {
    await new Promise((r) => setTimeout(r, 80));
    return { status: 200, finalUrl: url, data: '<html><head><title>Slow</title></head><body><p>Body text over forty chars for testing mutex.</p></body></html>' };
  };
  const [r1, r2] = await Promise.all([
    sheetSvc.runRuleNow(store, rule.id, { httpGet: slowHttp }),
    sheetSvc.runRuleNow(store, rule.id, { httpGet: slowHttp }),
  ]);
  assert.equal(r1.success, true);
  assert.equal(r2.success, false);
  assert.match(r2.error, /already running/i);
});
