const assert = require('node:assert/strict');
const { agentProvider, fixtureManager, mockManager } = require('../../utils/e2e-framework');

// End-to-end coverage for the custom Forms feature: Admin management, the public
// Content API that embedded forms post to, and submission notifications.

const SCHEMA = {
  fields: [
    { id: 'name', name: 'name', label: 'Your name', type: 'text', required: true },
    { id: 'message', name: 'message', label: 'Message', type: 'textarea' },
  ],
  notify_emails: ['alerts@example.com', 'team@example.com'],
};

describe('Forms API', function () {
  let adminAgent;
  let editorAgent;
  let anonymousAgent;
  let publicAgent;
  let formId;

  async function createForm(overrides = {}) {
    const { body } = await adminAgent
      .post('forms/')
      .body({
        forms: [
          {
            name: 'Contact us',
            status: 'active',
            schema: JSON.stringify(SCHEMA),
            ...overrides,
          },
        ],
      })
      .expectStatus(201);
    return body.forms[0];
  }

  async function submissions(id) {
    const { body } = await adminAgent.get(`forms/${id}/submissions/`).expectStatus(200);
    return body.form_submissions;
  }

  beforeAll(async function () {
    // Every agent boots Ghost, which resets the database: create them all before the fixtures
    adminAgent = await agentProvider.getAdminAPIAgent();
    editorAgent = await agentProvider.getAdminAPIAgent();
    anonymousAgent = await agentProvider.getAdminAPIAgent();
    publicAgent = await agentProvider.getContentAPIAgent();
    await fixtureManager.init('users');
    await adminAgent.loginAsOwner();
    await editorAgent.loginAsEditor();
  });

  beforeEach(function () {
    mockManager.mockMail();
  });

  afterEach(function () {
    mockManager.restore();
  });

  describe('Admin', function () {
    it('creates, reads, lists and edits a form', async function () {
      const form = await createForm();
      formId = form.id;
      assert.equal(form.name, 'Contact us');

      const { body: read } = await adminAgent.get(`forms/${formId}/`).expectStatus(200);
      assert.equal(read.forms[0].id, formId);

      const { body: list } = await adminAgent.get('forms/').expectStatus(200);
      assert.ok(list.forms.some((f) => f.id === formId));

      const { body: edited } = await adminAgent
        .put(`forms/${formId}/`)
        .body({ forms: [{ name: 'Contact the team' }] })
        .expectStatus(200);
      assert.equal(edited.forms[0].name, 'Contact the team');
    });

    it('keeps the notification recipients for Admin', async function () {
      const { body } = await adminAgent.get(`forms/${formId}/`).expectStatus(200);
      const schema = JSON.parse(body.forms[0].schema);
      assert.deepEqual(schema.notify_emails, SCHEMA.notify_emails);
    });

    it('rejects unauthenticated requests', async function () {
      await anonymousAgent.get('forms/').expectStatus(403);
    });

    it('does not let an Editor read submitter data', async function () {
      await editorAgent.get(`forms/${formId}/submissions/`).expectStatus(403);
    });

    it('deletes a form', async function () {
      const form = await createForm({ name: 'Temporary' });
      await adminAgent.delete(`forms/${form.id}/`).expectStatus(204);
      await adminAgent.get(`forms/${form.id}/`).expectStatus(404);
    });
  });

  describe('Public Content API', function () {
    it('serves an active form without its notification recipients', async function () {
      const { body } = await publicAgent.get(`forms/${formId}/`).expectStatus(200);
      const form = body.forms ? body.forms[0] : body;
      const schema = typeof form.schema === 'string' ? JSON.parse(form.schema) : form.schema;
      assert.equal(schema.fields.length, 2);
      assert.equal(schema.notify_emails, undefined);
      assert.doesNotMatch(JSON.stringify(body), /alerts@example\.com/);
    });

    it('returns 404 for an unknown form', async function () {
      await publicAgent.get('forms/000000000000000000000000/').expectStatus(404);
    });

    it('stores a submission with only the fields the form defines', async function () {
      await publicAgent
        .post(`forms/${formId}/submissions/`)
        .body({ submissions: [{ name: 'Asha', message: 'Hello', injected: 'not a field' }] })
        .expectStatus(201);

      const stored = await submissions(formId);
      assert.equal(stored.length, 1);
      const data = typeof stored[0].data === 'string' ? JSON.parse(stored[0].data) : stored[0].data;
      assert.equal(data.name, 'Asha');
      assert.equal(data.message, 'Hello');
      assert.equal(data.injected, undefined);
    });

    it('emails the notification recipients about a submission', async function () {
      await publicAgent
        .post(`forms/${formId}/submissions/`)
        .body({ submissions: [{ name: 'Ravi <b>bold</b>', message: 'Second' }] })
        .expectStatus(201);

      const email = await mockManager.assert.sentEmailEventually({
        to: 'alerts@example.com, team@example.com',
        subject: 'New submission: Contact the team',
      });
      assert.match(email.html, /Ravi &lt;b&gt;bold&lt;\/b&gt;/);
      assert.match(email.html, /Your name/);
    });

    it('silently drops honeypot submissions without storing or emailing', async function () {
      const before = (await submissions(formId)).length;

      await publicAgent
        .post(`forms/${formId}/submissions/`)
        .body({ submissions: [{ name: 'bot', message: 'spam', _hp: 'filled' }] })
        .expectStatus(201);

      assert.equal((await submissions(formId)).length, before);
      mockManager.assert.sentEmailCount(0);
    });

    it('rejects submissions over 64KB before they reach the service', async function () {
      // A raw body, so the request carries Content-Length like a browser's does
      await publicAgent
        .post(`forms/${formId}/submissions/`)
        .header('Content-Type', 'application/json')
        .body(JSON.stringify({ submissions: [{ name: 'Big', message: 'x'.repeat(70 * 1024) }] }))
        .expectStatus(413);
    });

    it('does not accept submissions for an archived form', async function () {
      const form = await createForm({ name: 'Closed', status: 'archived' });
      await publicAgent
        .post(`forms/${form.id}/submissions/`)
        .body({ submissions: [{ name: 'Late' }] })
        .expectStatus(400);
    });
  });
});
