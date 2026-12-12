const GATED = {
  yolo: [],
  auto: ['Bash', 'run_code'],
  ask: ['Bash', 'run_code', 'write_file', 'edit_file', 'thebird_register', 'thebird_unregister'],
};

export const PERMISSION_MODES = Object.keys(GATED);

const describe = (name, input = {}) => `${name} ${input.command ?? input.path ?? input.id ?? ''}`.trim().slice(0, 120);

export const createPermissions = ({ ask, mode = 'yolo' } = {}) => {
  const state = { mode: GATED[mode] ? mode : 'yolo', allow: new Set() };
  const allowed = async (name, input) => {
    if (!GATED[state.mode].includes(name) || state.allow.has(name)) return true;
    if (typeof ask !== 'function') return false;
    const answer = String(await ask(`Allow ${describe(name, input)}? y = yes, a = always allow ${name}, anything else = no`)).trim().toLowerCase();
    if (answer === 'a') state.allow.add(name);
    return answer === 'y' || answer === 'a';
  };
  return {
    get mode() {
      return state.mode;
    },
    set mode(next) {
      if (!GATED[next]) throw new Error(`permission mode must be one of ${PERMISSION_MODES.join(', ')}`);
      state.mode = next;
    },
    allow: state.allow,
    wrap: (tools) => {
      for (const tool of tools) {
        const run = tool.execute;
        tool.execute = async (input, context) => {
          if (await allowed(tool.name, input)) return run(input, context);
          throw new Error(`permission denied: ${describe(tool.name, input)} was not allowed in ${state.mode} mode`);
        };
      }
      return tools;
    },
  };
};
