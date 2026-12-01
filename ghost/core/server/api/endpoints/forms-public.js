const forms = require('../../services/forms').default;

/** @type {import('@tryghost/api-framework').Controller} */
const controller = {
  docName: 'forms',

  read: {
    headers: {
      cacheInvalidate: false,
    },
    data: ['id'],
    permissions: false,
    query(frame) {
      return forms.service.getPublicForm(frame.data, frame.options);
    },
  },

  addSubmission: {
    statusCode: 201,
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
    permissions: false,
    query(frame) {
      return forms.service.submitPublicForm(frame);
    },
  },

  getEmbedScript: {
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
    permissions: false,
    query(frame) {
      frame.response = async function (req, res) {
        const script = await forms.service.generateEmbedScript(frame.options.id);
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, private, no-store, must-revalidate');
        return res.send(script);
      };
    },
  },
};

module.exports = controller;
