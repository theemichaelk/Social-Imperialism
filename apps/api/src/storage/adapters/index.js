'use strict';

const s3Adapter = require('./s3');
const googleDriveAdapter = require('./googleDrive');
const onedriveAdapter = require('./onedrive');
const dropboxAdapter = require('./dropbox');
const boxAdapter = require('./box');
const webdavAdapter = require('./webdav');

const ADAPTERS = {
  amazon_s3: s3Adapter,
  s3_compatible: s3Adapter,
  google_drive: googleDriveAdapter,
  onedrive: onedriveAdapter,
  dropbox: dropboxAdapter,
  box: boxAdapter,
  webdav: webdavAdapter,
};

/**
 * Instantiate the storage adapter for a providerId.
 * @param {string} providerId
 * @param {object} creds
 * @param {object} [deps]
 */
function getAdapter(providerId, creds, deps = {}) {
  const impl = ADAPTERS[providerId];
  if (!impl) {
    const err = new Error(`Unsupported storage provider: ${providerId}`);
    err.status = 400;
    throw err;
  }
  return impl.createAdapter(creds, deps);
}

module.exports = {
  getAdapter,
};
