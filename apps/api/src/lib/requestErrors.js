'use strict';

/** Contain request-scoped errors so a failed HTTP response cannot terminate the API. */

function describeError(err) {
  try {
    const code = err && err.code ? String(err.code) : '';
    let message = err && err.message ? String(err.message) : String(err);
    message = message.replace(/(access_token|refresh_token|client_secret|code_verifier|code|token|secret|password)("?)\s*[:=]\s*("?)[^\s"'&,}]+/gi, '$1=[redacted]');
    return (code ? '[' + code + '] ' : '') + message.slice(0, 500);
  } catch (_) {
    return 'Unknown error';
  }
}

function logError(label, err) {
  try { console.error(label + ':', describeError(err)); } catch (_) { /* logging must not throw */ }
}

function responseDone(res) {
  return !!(res && (res.headersSent || res.writableEnded || res.destroyed));
}

/** Allow each response to be completed only once, including nested Express send calls. */
function guardSingleResponse(res, label = 'HTTP request') {
  let claimed = false;
  let depth = 0;
  const originals = {};
  for (const method of ['redirect', 'send', 'json']) {
    if (typeof res[method] !== 'function') continue;
    const original = res[method];
    originals[method] = original;
    res[method] = function guarded(...args) {
      if (depth > 0) return original.apply(this, args);
      if (claimed || responseDone(res)) {
        logError(label, new Error('Suppressed duplicate response'));
        return res;
      }
      claimed = true;
      depth += 1;
      try {
        return original.apply(this, args);
      } catch (err) {
        if (responseDone(res) || (err && err.code === 'ERR_HTTP_HEADERS_SENT')) {
          logError(label + ' after response was sent', err);
          return res;
        }
        claimed = false;
        throw err;
      } finally {
        depth -= 1;
      }
    };
  }
  return () => claimed || responseDone(res);
}

function safeOAuthRoute(label, handler) {
  return function wrappedOAuthRoute(req, res, next) {
    let done;
    const fail = (err) => {
      try {
        logError(label + (res && res.headersSent ? ' after response was sent' : ''), err);
        if (responseDone(res) || (done && done())) return;
        res.status(500).type('text/plain').send('OAuth callback failed');
      } catch (sendErr) {
        logError(label + ' error response failed', sendErr);
      }
    };
    try {
      done = guardSingleResponse(res, label);
      if (typeof res.on === 'function') {
        res.on('error', (err) => logError(label + ' response stream', err));
      }
      const result = handler(req, res, next);
      if (result && typeof result.then === 'function') {
        return Promise.resolve(result).then(() => undefined, fail);
      }
      return undefined;
    } catch (err) {
      fail(err);
      return undefined;
    }
  };
}

function isRequestScopedError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  if (['ERR_HTTP_HEADERS_SENT', 'ERR_STREAM_WRITE_AFTER_END', 'ERR_STREAM_DESTROYED', 'ERR_HTTP_INVALID_HEADER_VALUE',
    'ECONNRESET', 'EPIPE', 'ECONNABORTED', 'ERR_STREAM_PREMATURE_CLOSE'].includes(code)) return true;
  const message = String(err.message || '');
  if (/Cannot set headers after they are sent|Cannot write headers after they are sent/i.test(message)) return true;
  const stack = String(err.stack || '');
  // Fatal programming/runtime exhaustion should still restart the service.
  if (err instanceof RangeError && /heap|memory|call stack/i.test(message)) return false;
  return /node_modules[\\/](express|router|finalhandler)[\\/]|[\\/]apps[\\/]api[\\/]src[\\/]/.test(stack);
}

const INSTALLED = Symbol.for('social-imperialism.api-process-errors');
function installApiProcessErrorHandlers(proc = process) {
  if (proc[INSTALLED]) return;
  proc[INSTALLED] = true;
  proc.on('unhandledRejection', (reason) => {
    logError('[api] Unhandled promise rejection', reason);
  });
  proc.on('uncaughtException', (err) => {
    if (isRequestScopedError(err)) {
      logError('[api] Request-scoped exception', err);
      return;
    }
    logError('[api] Fatal uncaught exception', err);
    proc.exit(1);
  });
}

/** Forward rejected promises from any Express route to Express error handling. */
function patchExpressAsyncErrors() {
  let Layer;
  try { Layer = require('express/lib/router/layer'); } catch (_) { return; }
  if (!Layer || !Layer.prototype || Layer.prototype.handle_request.__siSafe) return;
  const original = Layer.prototype.handle_request;
  const patched = function handleRequest(req, res, next) {
    const fn = this.handle;
    if (typeof fn !== 'function' || fn.length > 3) return original.call(this, req, res, next);
    // Call through the original implementation with a wrapped function is not possible
    // without replacing this.handle; attach rejection handling to async functions only.
    let result;
    try {
      result = fn(req, res, next);
    } catch (err) {
      next(err);
      return undefined;
    }
    if (result && typeof result.then === 'function') {
      Promise.resolve(result).then(undefined, (err) => {
        if (responseDone(res)) {
          logError('[api] Async route error after response was sent', err);
          return;
        }
        logError('[api] Async route error', err);
        next(err);
      });
    }
    return result;
  };
  patched.__siSafe = true;
  Layer.prototype.handle_request = patched;
}

function apiErrorHandler(err, req, res, next) {
  logError('[api] Request failed', err);
  try {
    if (responseDone(res)) return;
    const status = Number(err && (err.status || err.statusCode)) || 500;
    const safeStatus = status >= 400 && status <= 599 ? status : 500;
    res.status(safeStatus).json({ error: safeStatus >= 500 ? 'Internal server error' : describeError(err) });
  } catch (sendErr) {
    logError('[api] Error response failed', sendErr);
  }
}

module.exports = {
  safeOAuthRoute,
  guardSingleResponse,
  installApiProcessErrorHandlers,
  patchExpressAsyncErrors,
  apiErrorHandler,
  isRequestScopedError,
  describeError,
};
