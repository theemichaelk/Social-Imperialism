'use strict';

const { parentPort, workerData } = require('worker_threads');
const { detectFacesInBgr } = require('./faceDetector');

try {
  const { frames, width, height, threshold } = workerData;
  const size = width * height * 3;
  const buf = Buffer.from(frames.buffer, frames.byteOffset, frames.byteLength);
  const out = [];
  for (let off = 0; off + size <= buf.length; off += size) {
    out.push(detectFacesInBgr(buf.subarray(off, off + size), width, height, { threshold }));
  }
  parentPort.postMessage({ ok: true, out });
} catch (err) {
  parentPort.postMessage({ ok: false, error: String(err && err.message ? err.message : err) });
}
