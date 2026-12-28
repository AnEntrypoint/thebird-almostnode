const unavailable = () => {
  throw new Error('the landlock sandbox runner is not available in the page');
};

export const LAUNCHER_BIN = 'landlock-run';
export const LAUNCHER_FAILURE_EXIT = 125;
export const launcherPath = unavailable;
export const probe = () => false;
export const grantArgs = unavailable;
