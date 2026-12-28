export const WORKSPACE = '/workspace';

export const typeOf = (info) => (['file', 'directory', 'symlink'].includes(info.type) ? info.type : 'other');

export const entriesOf = ({ entries, kinds }) => entries.map((entry, at) => ({ name: entry.replace(/\/$/, ''), directory: kinds[at] === 'directory' }));
