/**
 * Desktop CommonJS bridge to @si/core brandGroups engine.
 */
'use strict';

let coreBrandGroups = null;
try {
  const safeCoreRequire = require('./safeCoreRequire');
  coreBrandGroups = safeCoreRequire('brandGroups');
} catch {
  coreBrandGroups = require('../../../packages/core/src/brandGroups');
}

module.exports = coreBrandGroups;
