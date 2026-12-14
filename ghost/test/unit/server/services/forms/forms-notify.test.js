const assert = require('assert/strict');
const sinon = require('sinon');
const models = require('../../../../../core/server/models');
const {
  createFormsService,
  cleanNotifyEmails,
} = require('../../../../../core/server/services/forms/service');

function fakeForm(schema, name = 'Contact <b>Form</b>\r\nBcc: evil@x.com') {
  const data = {
    id: '6650f1c2a1b2c3d4e5f60718',
    name,
    status: 'active',
    schema: JSON.stringify(schema),
  };
  return { id: data.id, get: (k) => data[k] };
}

describe('Forms Service: submission notifications', function () {
  let mailer;
  let service;

  beforeEach(function () {
    mailer = { send: sinon.stub().resolves() };
    service = createFormsService({
      models,
      mailer,
      urlUtils: { urlFor: () => 'https://site.test/ghost/' },
      settingsCache: { get: () => 'My Site' },
      logging: { error: sinon.stub() },
    });
    sinon.stub(models.FormSubmission, 'add').resolves({ id: 'sub_1' });
  });

  afterEach(function () {
    sinon.restore();
    createFormsService({ models });
  });

  it('cleanNotifyEmails keeps valid, unique addresses, max 5', function () {
    assert.deepEqual(cleanNotifyEmails('A@x.com, a@x.com bad, b@y.org'), ['a@x.com', 'b@y.org']);
    assert.deepEqual(cleanNotifyEmails(['x@a.co', 'x\r\n@a.co', 5]), ['x@a.co']);
    assert.equal(cleanNotifyEmails(Array.from({ length: 9 }, (_, i) => `u${i}@a.co`)).length, 5);
    assert.deepEqual(cleanNotifyEmails(undefined), []);
  });

  it('emails recipients with escaped submission data', async function () {
    const schema = {
      fields: [{ id: 'msg', name: 'msg', label: 'Message', type: 'textarea' }],
      notify_emails: ['owner@site.test', 'team@site.test'],
    };
    sinon.stub(models.Form, 'findOne').resolves(fakeForm(schema));

    await service.submitForm('6650f1c2a1b2c3d4e5f60718', { msg: '<script>alert(1)</script>' });
    await new Promise(setImmediate);

    sinon.assert.calledOnce(mailer.send);
    const msg = mailer.send.firstCall.args[0];
    assert.equal(msg.to, 'owner@site.test, team@site.test');
    assert.ok(!/[\r\n]/.test(msg.subject), 'subject must be single line');
    assert.ok(msg.html.includes('&lt;script&gt;'));
    assert.ok(!msg.html.includes('<script>'));
    assert.ok(msg.html.includes('Message'));
    assert.ok(msg.html.includes('https://site.test/ghost/#/forms'));
  });

  it('does not email when no recipients are set', async function () {
    sinon.stub(models.Form, 'findOne').resolves(fakeForm({ fields: [] }));
    await service.submitForm('6650f1c2a1b2c3d4e5f60718', { a: 'b' });
    await new Promise(setImmediate);
    sinon.assert.notCalled(mailer.send);
  });

  it('still saves the submission when the mail fails', async function () {
    mailer.send.rejects(new Error('smtp down'));
    sinon
      .stub(models.Form, 'findOne')
      .resolves(fakeForm({ fields: [], notify_emails: ['o@s.co'] }));
    const res = await service.submitForm('6650f1c2a1b2c3d4e5f60718', { a: 'b' });
    await new Promise(setImmediate);
    assert.equal(res.id, 'sub_1');
  });

  it('getPublicForm hides notify_emails', async function () {
    sinon
      .stub(models.Form, 'findOne')
      .resolves(fakeForm({ fields: [], notify_emails: ['o@s.co'] }));
    const res = await service.getPublicForm({ id: '6650f1c2a1b2c3d4e5f60718' });
    assert.ok(!res.schema.includes('o@s.co'));
  });
});
