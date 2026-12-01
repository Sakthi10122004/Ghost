import { defineService } from '../../../kernel/define-service';

/**
 * Native forms: form definitions, public submissions, analytics and embed rendering.
 * The service is stateless apart from the models injected here.
 */
export default defineService('Forms', () => {
  const { createFormsService } = require('./service');

  return createFormsService({ models: require('../../models') });
});
