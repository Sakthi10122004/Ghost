/**
 * Restore for the full site export zip (Settings → Import/Export → "All data").
 *
 * That zip holds more than the content importer understands:
 *
 *   export.json, content/images|media|files/   → the normal content import (unchanged)
 *   forms/forms.json                            → form submissions, merged into the content import
 *   members.csv                                 → members CSV import
 *   themes/*.zip                                → installed (the active theme is never replaced)
 *   routes.yaml, redirects.yaml                 → applied
 *   post-analytics.csv, forms/submissions/*.csv → reports only, ignored
 *
 * The importer rejects a zip with more than one data format, so the extra parts are moved out of
 * the extracted folder before it is read, and restored after the content import has succeeded.
 */
const path = require('path');
const fs = require('fs-extra');
const logging = require('@tryghost/logging');

const EXTRAS = [
  'members.csv',
  'post-analytics.csv',
  'themes',
  'routes.yaml',
  'redirects.yaml',
  'forms',
];

// Bundled themes ship with Ghost and can't be overwritten by an upload
const BUNDLED_THEMES = ['casper', 'source'];

function extrasDirFor(extractedDir) {
  return `${extractedDir.replace(/[\\/]+$/, '')}-site-extras`;
}

/**
 * If the extracted zip is a full site export, move its extra parts out of the way.
 * @param {string} extractedDir
 * @returns {Promise<string|null>} the folder holding the extras, or null for any other zip
 */
async function splitSiteExport(extractedDir) {
  if (!(await fs.pathExists(path.join(extractedDir, 'export.json')))) {
    return null;
  }

  const present = [];
  for (const name of EXTRAS) {
    if (await fs.pathExists(path.join(extractedDir, name))) {
      present.push(name);
    }
  }
  if (present.length === 0) {
    return null;
  }

  // Exports made before this fix include Ghost's placeholder content/<folder>/README.md, which the
  // markdown importer would read as a second content format
  for (const folder of ['images', 'media', 'files']) {
    await fs.remove(path.join(extractedDir, 'content', folder, 'README.md'));
  }

  const extrasDir = extrasDirFor(extractedDir);
  await fs.ensureDir(extrasDir);
  for (const name of present) {
    await fs.move(path.join(extractedDir, name), path.join(extrasDir, name), { overwrite: true });
  }
  return extrasDir;
}

/**
 * Adds the form submissions from forms/forms.json to the content import, so the existing
 * forms/form_submissions importers restore them together (submissions are re-linked to the
 * imported forms).
 * @param {Object} importData the importer's loaded data ({data: {meta, data: {table: rows}}})
 * @param {string} extrasDir
 */
async function mergeFormsIntoImport(importData, extrasDir) {
  const formsFile = path.join(extrasDir, 'forms', 'forms.json');
  const tables = importData?.data?.data;
  if (!tables || !(await fs.pathExists(formsFile))) {
    return;
  }

  const { forms, form_submissions: submissions } = await fs.readJson(formsFile);
  if (Array.isArray(forms) && !(tables.forms && tables.forms.length)) {
    tables.forms = forms;
  }
  if (Array.isArray(submissions) && submissions.length) {
    tables.form_submissions = submissions;
  }
}

async function attempt(summary, label, fn) {
  try {
    summary[label] = await fn();
  } catch (err) {
    summary[label] = `failed: ${err.message}`;
    logging.error(err, `[Site restore] ${label} failed`);
  }
}

/**
 * Restores the extra parts after the content import. Each part is independent: one failing is
 * logged and the rest still run.
 * @param {string} extrasDir
 * @param {{user?: {email?: string}}} [importOptions]
 * @returns {Promise<Object<string, string>>} what was restored, per part
 */
async function restoreSiteExtras(extrasDir, importOptions = {}) {
  const summary = {};
  const file = (name) => path.join(extrasDir, name);

  if (await fs.pathExists(file('themes'))) {
    await attempt(summary, 'themes', async () => {
      const themeService = require('../../services/themes');
      const installed = [];
      for (const zipName of await fs.readdir(file('themes'))) {
        const name = path.basename(zipName, '.zip');
        const activeTheme = require('../../../shared/settings-cache').get('active_theme');
        // Uploading over the active theme would switch the live site's code: skip it
        if (!zipName.endsWith('.zip') || BUNDLED_THEMES.includes(name) || name === activeTheme) {
          continue;
        }
        await themeService.api.setFromZip({ path: file(`themes/${zipName}`), name: zipName });
        installed.push(name);
      }
      return installed.length ? `installed ${installed.join(', ')}` : 'nothing to install';
    });
  }

  if (await fs.pathExists(file('routes.yaml'))) {
    await attempt(summary, 'routes', async () => {
      const routeSettings = require('../../services/route-settings');
      await routeSettings.api.upload(await fs.readFile(file('routes.yaml'), 'utf8'));
      return 'applied';
    });
  }

  if (await fs.pathExists(file('redirects.yaml'))) {
    await attempt(summary, 'redirects', async () => {
      const customRedirects = require('../../services/custom-redirects');
      const { parseYaml } = require('../../services/custom-redirects/redirect-config-parser');
      await customRedirects.api.replace(
        parseYaml(await fs.readFile(file('redirects.yaml'), 'utf8')),
      );
      return 'applied';
    });
  }

  if (await fs.pathExists(file('members.csv'))) {
    await attempt(summary, 'members', async () => {
      const membersService = require('../../services/members');
      await membersService.importCSV({
        filePath: file('members.csv'),
        extraLabels: [],
        requestUserEmail: importOptions.user?.email ?? null,
      });
      return 'imported';
    });
  }

  logging.info(`[Site restore] ${JSON.stringify(summary)}`);
  return summary;
}

module.exports = {
  splitSiteExport,
  mergeFormsIntoImport,
  restoreSiteExtras,
  extrasDirFor,
};
