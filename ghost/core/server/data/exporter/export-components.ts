export const SYNC_EXPORT_COMPONENTS = [
  'members',
  'analytics',
  'content',
  'themes',
  'routes',
  // Forms (forms.json) and one submissions CSV per form
  'forms',
  // Self-hosted: uploaded images, video/audio and files are zipped straight into the download
  'media',
] as const;

export const ASYNC_EXPORT_COMPONENTS = [...SYNC_EXPORT_COMPONENTS] as const;
