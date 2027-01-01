'use strict';

/** Safe Multi-Account Operations layer barrel. */
module.exports = {
  operations: require('./operations'),
  content: require('./content'),
  campaigns: require('./campaigns'),
  desk: require('./desk'),
  spintax: require('./spintax'),
  windows: require('./windows'),
  store: require('./opsStore'),
  routes: require('./routes'),
  handlers: require('./handlers'),
};
