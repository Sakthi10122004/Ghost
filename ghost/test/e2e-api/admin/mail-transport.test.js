const assert = require('node:assert/strict');
const { agentProvider, fixtureManager, configUtils } = require('../../utils/e2e-framework');
const db = require('../../../core/server/data/db');

// The custom Admin mail transport: who may change it, how the password is stored, and
// how Admin reports the server configuration it falls back to.

const SMTP_SETTINGS = [
  { key: 'mail_transport', value: 'smtp' },
  { key: 'mail_smtp_host', value: 'smtp.admin.example' },
  { key: 'mail_smtp_port', value: '2525' },
  { key: 'mail_smtp_user', value: 'admin-user' },
  { key: 'mail_smtp_pass', value: 'admin-secret' },
];

const SERVER_CONFIG_SETTINGS = [
  { key: 'mail_transport', value: 'smtp' },
  { key: 'mail_smtp_host', value: null },
  { key: 'mail_smtp_port', value: null },
  { key: 'mail_smtp_user', value: null },
  { key: 'mail_smtp_pass', value: null },
  { key: 'mail_smtp_secure', value: false },
];

const valueOf = (body, key) => body.settings.find((s) => s.key === key)?.value;
const storedValue = async (key) => (await db.knex('settings').where({ key }).first()).value;

describe('Mail transport settings', function () {
  let ownerAgent;
  let adminAgent;

  beforeAll(async function () {
    // Every agent boots Ghost, which resets the database: create them all before the fixtures
    ownerAgent = await agentProvider.getAdminAPIAgent();
    adminAgent = await agentProvider.getAdminAPIAgent();
    await fixtureManager.init('users');
    await ownerAgent.loginAsOwner();
    await adminAgent.loginAsAdmin();
  });

  afterEach(async function () {
    await configUtils.restore();
  });

  it('lets the Owner save SMTP settings and never returns the password', async function () {
    await ownerAgent.put('settings/').body({ settings: SMTP_SETTINGS }).expectStatus(200);

    const { body } = await ownerAgent.get('settings/?group=email').expectStatus(200);
    assert.equal(valueOf(body, 'mail_smtp_host'), 'smtp.admin.example');
    assert.notEqual(valueOf(body, 'mail_smtp_pass'), 'admin-secret');
  });

  it('stores the SMTP password encrypted', async function () {
    const stored = await storedValue('mail_smtp_pass');
    assert.match(stored, /^enc:v1:/);
    assert.doesNotMatch(stored, /admin-secret/);
  });

  it('does not let an Administrator change the mail transport', async function () {
    await adminAgent
      .put('settings/')
      .body({ settings: [{ key: 'mail_smtp_host', value: 'smtp.attacker.example' }] })
      .expectStatus(403);

    assert.equal(await storedValue('mail_smtp_host'), 'smtp.admin.example');
  });

  it('clears the saved password when the server changes without a new one', async function () {
    await ownerAgent
      .put('settings/')
      .body({ settings: [{ key: 'mail_smtp_host', value: 'smtp.other.example' }] })
      .expectStatus(200);

    assert.equal(await storedValue('mail_smtp_pass'), null);
  });

  it('switches back to the server configuration', async function () {
    await ownerAgent.put('settings/').body({ settings: SERVER_CONFIG_SETTINGS }).expectStatus(200);

    assert.equal(await storedValue('mail_smtp_host'), null);
    assert.equal(await storedValue('mail_smtp_user'), null);
    assert.equal(await storedValue('mail_smtp_pass'), null);
  });

  it('shows the server SMTP host to Admin but never its credentials', async function () {
    configUtils.set('mail', {
      transport: 'SMTP',
      options: { host: 'smtp.server.example', auth: { user: 'server-user', pass: 'server-pass' } },
    });

    const { body } = await ownerAgent.get('config/').expectStatus(200);
    assert.deepEqual(body.config.mailServer, { transport: 'smtp', host: 'smtp.server.example' });
    assert.doesNotMatch(JSON.stringify(body), /server-user|server-pass/);
  });
});
