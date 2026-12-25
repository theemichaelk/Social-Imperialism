'use strict';

/**
 * Viral Format Deconstructor — QuantumBus events (dot-style names; colon aliases documented).
 * Emission goes through commandoEvents.emitCommandoEvent which is scoped, applies
 * redactCommando, and skips (fail-closed) unresolvable scopes.
 */
const events = require('../commandoEvents');
const cs = require('../commandoStore');

const VIRAL_EVENTS = Object.freeze({
  FORMAT_DECONSTRUCTED: 'commando.format_deconstructed',
  FORMAT_KIT_BUILT: 'commando.format_kit_built',
  VIRAL_VARIANT_GENERATED: 'commando.viral_variant_generated',
  FORMAT_KIT_EXPORT_PLANNED: 'commando.format_kit_export_planned',
  FORMAT_KIT_EXPORTED: 'commando.format_kit_exported',
  FORMAT_KIT_HANDED_OFF: 'commando.format_kit_handed_off',
});
const EVENT_ALIASES = Object.freeze({
  'commando:format-deconstructed': 'commando.format_deconstructed',
  'commando:viral-variant-generated': 'commando.viral_variant_generated',
});

function emitViralEvent(scope, type, payload = {}) {
  const resolved = EVENT_ALIASES[type] || type;
  return events.emitCommandoEvent(scope, resolved, cs.redactCommando(payload && typeof payload === 'object' ? payload : { value: payload }));
}

module.exports = { VIRAL_EVENTS, EVENT_ALIASES, emitViralEvent };
