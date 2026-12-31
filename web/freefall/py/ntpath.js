import { environ } from './os.js';

export const basename = (p) => String(p).slice(Math.max(String(p).lastIndexOf('/'), String(p).lastIndexOf('\\')) + 1);
export const isabs = (p) => /^(?:[a-zA-Z]:)?[\\/]/.test(String(p));
export const expanduser = (p) => {
  const s = String(p);
  if (!/^~($|[\\/])/.test(s)) return s;
  const drive = environ.get('HOMEDRIVE', '');
  const home = environ.get('USERPROFILE', null) ?? (environ.get('HOMEPATH', null) === null ? null : drive + environ.get('HOMEPATH'));
  return home === null ? s : home + s.slice(1);
};
