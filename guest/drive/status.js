import { count, lasting, sizeOf } from './words.js';

const LOW = 0.1;

const phaseOf = ({ client, account, code, root }) => {
  if (code) return 'code';
  if (!account) return client ? 'signed-out' : 'no-client';
  return root ? 'on' : 'choose';
};

const bottomLine = ({ phase, state, waiting, coming, problems, conflicts, paused, blocked, code, opening }) => {
  if (phase === 'no-client') return ['Your files are only in this browser: Google Drive is not set up for this site yet.', 'attention'];
  if (phase === 'signed-out') return ['Your files are only in this browser. Connect Google Drive to keep them safe.', 'attention'];
  if (phase === 'code') return [`Enter the code ${code.code} on Google's page to connect.`, 'busy'];
  if (opening || (phase === 'on' && !state.planned && !blocked)) return ['Looking at what is on Google Drive.', 'busy'];
  if (phase === 'choose') return ['Google Drive is connected. Choose what to open.', 'attention'];
  const files = count(waiting.files, 'file');
  const wait = waiting.files === 1 ? 'is' : 'are';
  const rest = waiting.files ? `${files} ${wait} waiting` : 'Everything was saved before';
  if (blocked === 'signed-out') return [`Google asks you to sign in again. ${rest}.`, 'error'];
  if (blocked === 'folder-gone') return ['The folder of this sandbox was deleted on Google Drive. Nothing is saved now.', 'error'];
  if (paused) return [`Saving is paused. ${rest}.`, 'attention'];
  if (state.online === false) return [waiting.files ? `${files} ${wait} waiting: you are offline.` : 'You are offline. Everything was saved before.', 'attention'];
  if (state.full) return [`Your Google Drive is full. ${rest}.`, 'error'];
  const kept = problems.filter(({ full }) => full);
  if (kept.length) return [`The disk of this machine is full: ${count(kept.length, 'file')} could not be ${kept.some(({ what }) => what === 'upload') ? 'saved to' : 'fetched from'} Google Drive.`, 'error'];
  if (problems.length) return [`${count(problems.length, 'file')} could not be saved. Everything else is safe.`, 'error'];
  if (waiting.files && coming.files) return [`Saving ${files} and fetching ${count(coming.files, 'file')}.`, 'busy'];
  if (waiting.files) return [`Saving ${files} to Google Drive.`, 'busy'];
  if (coming.files) return [`Fetching ${count(coming.files, 'file')} from Google Drive.`, 'busy'];
  if (state.settling) return ['Bringing this machine and Google Drive in line.', 'busy'];
  if (state.online === null) return ['Connecting to Google Drive.', 'busy'];
  if (conflicts.length) return [`Everything is saved. ${count(conflicts.length, 'file')} changed in two places, and both versions are kept.`, 'attention'];
  return ['Everything is saved to Google Drive.', 'ok'];
};

const retry = { label: 'Try again now', do: 'resume' };

const syncAction = ({ phase, blocked, state, paused, problems }) => {
  if (phase === 'signed-out' || blocked === 'signed-out') return { label: 'Connect Google Drive', do: 'connect' };
  if (blocked === 'folder-gone') return { label: 'Choose another', do: 'leave-folder' };
  if (paused) return { label: 'Go on', do: 'go-on' };
  if (state.full) return { label: 'Get more room', href: 'https://drive.google.com/drive/quota' };
  if (problems.some(({ full }) => full)) return { label: 'Free up space', do: 'tidy' };
  return state.online === false || problems.length ? retry : undefined;
};

const syncItem = (now) => {
  const { phase, transfers, waiting, coming, sentence } = now;
  const action = syncAction(now);
  if (phase !== 'on') return { label: 'Files', value: phase === 'choose' ? 'Connected, nothing chosen yet' : 'Only in this browser', level: 'attention', action };
  const speed = transfers.reduce((sum, job) => sum + job.speed, 0);
  const bytes = waiting.bytes + coming.bytes;
  const files = waiting.files + coming.files;
  const left = speed > 0 ? `, ${lasting((bytes / speed) * 1000)}` : '';
  return { label: 'Files', value: files ? `${count(files, 'file')} to go, ${sizeOf(bytes)}${left}` : `${count(now.saved, 'file')} saved${now.conflicts.length ? `, ${now.conflicts.length} to look at` : ''}`, level: sentence[1], action };
};

const roomItem = ({ room, archived, phase }) => {
  const low = room.free < room.size * LOW;
  const away = archived.count ? `. ${count(archived.count, 'older file')} (${sizeOf(archived.bytes)}) on Google Drive only` : '';
  return { label: 'Disk space', value: `${sizeOf(room.free)} free${away}`, level: low ? 'attention' : 'ok', ...(phase === 'on' ? { action: { label: 'Free up space', do: 'tidy' } } : {}) };
};

const internetItem = ({ internet, pageNetwork }) => {
  if (internet === null) return { label: 'Internet', value: 'Checking', level: 'busy' };
  if (!internet) return { label: 'Internet', value: 'Not connected', level: 'attention', action: retry };
  return { label: 'Internet', value: pageNetwork ? 'Connected through the browser: only sites that allow it' : 'Connected, every site', level: 'ok', ...(pageNetwork ? { action: { label: 'What works?', open: 'network' } } : {}) };
};

export const describe = (facts) => {
  const now = { ...facts, phase: phaseOf(facts) };
  now.sentence = bottomLine(now);
  const [line, level] = now.sentence;
  const items = [syncItem(now), roomItem(now), internetItem(now), now.ai];
  const { phase, code, sandboxes, transfers, waiting, coming, history, conflicts, problems, archived, paused, days, picker, ownClient, about, link, home, left, documents, state, failed } = now;
  return { line, level, items, phase, code: code && { code: code.code, url: code.url, expires: code.expires }, sandboxes, transfers, waiting, coming, history, conflicts, problems, archived, paused, days, picker, ownClient, about, link, home, left, documents, failed, savedAt: state.savedAt };
};
