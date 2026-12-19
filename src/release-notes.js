// Config-free Vite test servers use the source package version. The regular
// Vite plugin replaces this module with only the checked build's notes.
import { version } from '../package.json';
import entries from './release-notes.json';

export { version };
export const releaseNotes = entries[version];
