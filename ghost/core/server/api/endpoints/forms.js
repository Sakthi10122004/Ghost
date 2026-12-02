const errors = require('@tryghost/errors');
const tpl = require('@tryghost/tpl');
const { getCSVExportFileName } = require('./utils/csv-export-filename');
const models = require('../../models');
const forms = require('../../services/forms').default;

const messages = {
  formNotFound: 'Form not found.',
  submissionNotFound: 'Form submission not found.',
};

/** @type {import('@tryghost/api-framework').Controller} */
const controller = {
  docName: 'forms',

  browse: {
    headers: {
      cacheInvalidate: false,
    },
    options: ['limit', 'order', 'page', 'filter'],
    permissions: true,
    query(frame) {
      const options = Object.assign({}, frame.options);
      delete options.include;
      return models.Form.findPage(options);
    },
  },

  read: {
    headers: {
      cacheInvalidate: false,
    },
    data: ['id'],
    options: [],
    permissions: true,
    async query(frame) {
      const options = Object.assign({}, frame.options);
      delete options.include;
      const model = await models.Form.findOne(frame.data, options);
      if (!model) {
        throw new errors.NotFoundError({
          message: tpl(messages.formNotFound),
        });
      }

      return model;
    },
  },

  add: {
    statusCode: 201,
    headers: {
      cacheInvalidate: false,
    },
    permissions: true,
    query(frame) {
      return models.Form.add(frame.data.forms[0], frame.options);
    },
  },

  edit: {
    headers: {
      cacheInvalidate: true,
    },
    options: ['id'],
    validation: {
      options: {
        id: {
          required: true,
        },
      },
    },
    permissions: true,
    async query(frame) {
      const model = await models.Form.edit(frame.data.forms[0], frame.options);
      if (!model) {
        throw new errors.NotFoundError({
          message: tpl(messages.formNotFound),
        });
      }

      await forms.service.syncFormToAttachedPosts(frame.options.id);

      return model;
    },
  },

  destroy: {
    statusCode: 204,
    headers: {
      cacheInvalidate: true,
    },
    options: ['id'],
    validation: {
      options: {
        id: {
          required: true,
        },
      },
    },
    permissions: true,
    async query(frame) {
      await forms.service.cleanupFormFromPostsAndPages(frame.options.id);
      return models.Form.destroy({ ...frame.options, require: true });
    },
  },

  browseSubmissions: {
    headers: {
      cacheInvalidate: false,
    },
    options: ['id', 'limit', 'order', 'page', 'filter'],
    validation: {
      options: {
        id: {
          required: true,
        },
      },
    },
    // Submissions are personal data: same access as members (Editors can build forms, not read them)
    permissions: {
      method: 'browse',
      docName: 'member',
    },
    query(frame) {
      const formId = frame.options.id;
      // Scope with a transformer rather than string concatenation, so a crafted filter can't
      // escape the form_id condition
      return models.FormSubmission.findPage({
        ...frame.options,
        mongoTransformer: (query) => ({ $and: [query || {}, { form_id: formId }] }),
      });
    },
  },

  destroySubmission: {
    statusCode: 204,
    headers: {
      cacheInvalidate: false,
    },
    options: ['id', 'submission_id'],
    validation: {
      options: {
        id: {
          required: true,
        },
        submission_id: {
          required: true,
        },
      },
    },
    permissions: {
      method: 'destroy',
      docName: 'member',
    },
    async query(frame) {
      // destroy() only looks at id: check the submission really belongs to this form first
      await models.FormSubmission.findOne(
        { id: frame.options.submission_id, form_id: frame.options.id },
        { require: true },
      );
      const deleted = await models.FormSubmission.destroy({
        id: frame.options.submission_id,
        form_id: frame.options.id,
        require: true,
      });
      return deleted;
    },
  },

  exportSubmissions: {
    headers: {
      disposition: {
        type: 'csv',
        value() {
          return getCSVExportFileName('form-submissions');
        },
      },
      contentType: 'text/csv',
      cacheInvalidate: false,
    },
    response: {
      format: 'plain',
    },
    options: ['id'],
    validation: {
      options: {
        id: {
          required: true,
        },
      },
    },
    permissions: {
      method: 'browse',
      docName: 'member',
    },
    query(frame) {
      return forms.service.exportSubmissionsCSV(frame.options.id);
    },
  },

  browseAttachedPosts: {
    headers: {
      cacheInvalidate: false,
    },
    options: ['id'],
    validation: {
      options: {
        id: {
          required: true,
        },
      },
    },
    permissions: {
      method: 'browse',
      docName: 'forms',
    },
    async query(frame) {
      const posts = await forms.service.getFormAttachedPosts(frame.options.id);
      return {
        posts: posts || [],
      };
    },
  },

  attachToPost: {
    headers: {
      cacheInvalidate: true,
    },
    options: ['id'],
    validation: {
      options: {
        id: {
          required: true,
        },
      },
    },
    permissions: {
      method: 'edit',
      docName: 'forms',
    },
    query(frame) {
      return forms.service.attachFormToPost(frame.options.id, frame.data);
    },
  },

  detachFromPost: {
    headers: {
      cacheInvalidate: true,
    },
    options: ['id'],
    validation: {
      options: {
        id: {
          required: true,
        },
      },
    },
    permissions: {
      method: 'edit',
      docName: 'forms',
    },
    query(frame) {
      return forms.service.detachFormFromPost(frame.options.id, frame.data);
    },
  },
};

module.exports = controller;
