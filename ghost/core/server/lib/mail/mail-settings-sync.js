// # Mail settings sync
//
// Ghost keeps settings in a per-process cache that is only updated by the process that saved them.
// When more than one Ghost process shares a database (several pods, or a rolling deploy), a
// mail transport change saved in Admin would only reach the process that handled the request, and
// the others would keep sending with the old credentials until they restart.
//
// Mail is the one place where acting on a stale value goes wrong silently, so before sending the
// mailer re-reads the mail settings from the database, at most once per interval, and writes any
// change into the local cache. Everything else in Ghost then sees the same values too.
const logging = require('@tryghost/logging');
const settingsCache = require('../../../shared/settings-cache');

const MAIL_SETTING_KEYS = [
  'mail_transport',
  'mail_smtp_host',
  'mail_smtp_port',
  'mail_smtp_user',
  'mail_smtp_pass',
  'mail_smtp_secure',
];

const SYNC_INTERVAL_MS = 10 * 1000;

let lastSyncAt = 0;
let inFlight = null;

async function readMailSettings() {
  // Required lazily: the models are not initialised in every context that loads the mailer
  const models = require('../../models');
  if (!models.Settings) {
    return null;
  }

  return models.Settings.forge()
    .query((qb) => qb.whereIn('key', MAIL_SETTING_KEYS))
    .fetchAll({ context: { internal: true } });
}

/**
 * Brings the cached mail settings in line with the database.
 * Never throws: on failure the mailer keeps using the cached values, as before.
 *
 * @param {object} [options]
 * @param {boolean} [options.force] - sync even if the last sync is recent
 * @returns {Promise<void>}
 */
async function syncMailSettings({ force = false } = {}) {
  if (!force && Date.now() - lastSyncAt < SYNC_INTERVAL_MS) {
    return;
  }
  if (inFlight) {
    return inFlight;
  }

  inFlight = (async () => {
    try {
      const rows = await readMailSettings();
      if (!rows) {
        return;
      }
      for (const row of rows.models) {
        const fresh = row.toJSON();
        const cached = settingsCache.get(fresh.key, { resolve: false });
        if (!cached || cached.value !== fresh.value) {
          settingsCache.set(fresh.key, fresh);
        }
      }
      lastSyncAt = Date.now();
    } catch (err) {
      logging.warn(`Could not refresh mail settings from the database: ${err.message}`);
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}

module.exports = {
  MAIL_SETTING_KEYS,
  SYNC_INTERVAL_MS,
  syncMailSettings,
  // For tests
  _reset() {
    lastSyncAt = 0;
    inFlight = null;
  },
};
