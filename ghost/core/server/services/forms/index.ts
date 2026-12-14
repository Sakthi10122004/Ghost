import { defineService } from '../../../kernel/define-service';

/**
 * Native forms: form definitions, public submissions, analytics and embed rendering.
 * The service is stateless apart from the models and mail dependencies injected here.
 */
export default defineService('Forms', () => {
  const { createFormsService } = require('./service');
  const { GhostMailer } = require('../../lib/mail');

  return createFormsService({
    models: require('../../models'),
    mailer: new GhostMailer(),
    urlUtils: require('../../../shared/url-utils').default,
    settingsCache: require('../../../shared/settings-cache'),
    logging: require('@tryghost/logging'),
  });
});
