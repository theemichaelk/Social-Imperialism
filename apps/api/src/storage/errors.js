'use strict';

/**
 * Typed storage errors shared by all storage adapters and the org storage resolver.
 */

class StorageAuthError extends Error {
  /**
   * Credentials were rejected, expired, or revoked by the storage provider.
   * @param {string} [message]
   * @param {object} [options]
   */
  constructor(message = 'Storage credentials were rejected or revoked.', options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'StorageAuthError';
    this.status = options.status || 401;
    this.code = 'STORAGE_AUTH_ERROR';
  }
}

class StorageUnavailableError extends Error {
  /**
   * Org storage connection is broken/unreachable and cannot accept or serve media.
   * @param {string} [message]
   * @param {object} [options]
   */
  constructor(message = 'Storage disconnected — reconnect it in Settings → Storage.', options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'StorageUnavailableError';
    this.status = 409;
    this.code = 'STORAGE_UNAVAILABLE';
  }
}

class StorageNotFoundError extends Error {
  /**
   * Requested object or file does not exist in the storage provider.
   * @param {string} [message]
   * @param {object} [options]
   */
  constructor(message = 'Storage object not found.', options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'StorageNotFoundError';
    this.status = 404;
    this.code = 'STORAGE_NOT_FOUND';
  }
}

module.exports = {
  StorageAuthError,
  StorageUnavailableError,
  StorageNotFoundError,
};
