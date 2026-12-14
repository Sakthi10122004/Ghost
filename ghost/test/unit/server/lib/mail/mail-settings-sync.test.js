const assert = require('node:assert/strict');
const sinon = require('sinon');
const logging = require('@tryghost/logging');
const models = require('../../../../../core/server/models');
const settingsCache = require('../../../../../core/shared/settings-cache');
const mailSettingsSync = require('../../../../../core/server/lib/mail/mail-settings-sync');

// The database rows another Ghost process saved, as the Settings model returns them
function stubDatabase(rows) {
  const fetchAll = sinon.stub().resolves({
    models: rows.map((row) => ({ toJSON: () => ({ ...row }) })),
  });
  const query = sinon.stub().returns({ fetchAll });
  sinon.stub(models, 'Settings').value({ forge: () => ({ query }) });
  return { fetchAll, query };
}

function stubCache(entries) {
  sinon.stub(settingsCache, 'get').callsFake((key) => entries[key]);
  return sinon.stub(settingsCache, 'set');
}

describe('Mail settings sync', function () {
  beforeEach(function () {
    mailSettingsSync._reset();
  });

  afterEach(function () {
    sinon.restore();
  });

  it('updates the cache with mail settings saved by another process', async function () {
    stubDatabase([
      { key: 'mail_smtp_host', value: 'smtp.new.example' },
      { key: 'mail_smtp_user', value: 'same-user' },
    ]);
    const set = stubCache({
      mail_smtp_host: { key: 'mail_smtp_host', value: 'smtp.old.example' },
      mail_smtp_user: { key: 'mail_smtp_user', value: 'same-user' },
    });

    await mailSettingsSync.syncMailSettings();

    sinon.assert.calledOnceWithExactly(set, 'mail_smtp_host', {
      key: 'mail_smtp_host',
      value: 'smtp.new.example',
    });
  });

  it('only reads the mail settings', async function () {
    const { query } = stubDatabase([]);
    stubCache({});
    const whereIn = sinon.stub();

    await mailSettingsSync.syncMailSettings();

    query.firstCall.args[0]({ whereIn });
    sinon.assert.calledOnceWithExactly(whereIn, 'key', mailSettingsSync.MAIL_SETTING_KEYS);
  });

  it('reads the database at most once per interval unless forced', async function () {
    const { fetchAll } = stubDatabase([]);
    stubCache({});

    await mailSettingsSync.syncMailSettings();
    await mailSettingsSync.syncMailSettings();
    assert.equal(fetchAll.callCount, 1);

    await mailSettingsSync.syncMailSettings({ force: true });
    assert.equal(fetchAll.callCount, 2);
  });

  it('shares one database read between concurrent callers', async function () {
    const { fetchAll } = stubDatabase([]);
    stubCache({});

    await Promise.all([
      mailSettingsSync.syncMailSettings({ force: true }),
      mailSettingsSync.syncMailSettings({ force: true }),
    ]);

    assert.equal(fetchAll.callCount, 1);
  });

  it('keeps the cached values and retries next time when the database read fails', async function () {
    const { fetchAll } = stubDatabase([]);
    fetchAll.rejects(new Error('connection lost'));
    const set = stubCache({});
    const warn = sinon.stub(logging, 'warn');

    await mailSettingsSync.syncMailSettings();

    sinon.assert.notCalled(set);
    sinon.assert.calledOnce(warn);

    await mailSettingsSync.syncMailSettings();
    assert.equal(fetchAll.callCount, 2);
  });

  it('does nothing before the models are initialised', async function () {
    sinon.stub(models, 'Settings').value(undefined);
    const set = stubCache({});

    await mailSettingsSync.syncMailSettings();

    sinon.assert.notCalled(set);
  });
});
