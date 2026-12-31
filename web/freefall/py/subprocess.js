import { Exception, FileNotFoundError, cls, kw, takeKw } from './core.js';
import { repr as reprOf } from './format.js';

export const PIPE = -1;
export const STDOUT = -2;
export const DEVNULL = -3;
export const SubprocessError = cls(class SubprocessError extends Exception {});
export const TimeoutExpired = cls(
  class TimeoutExpired extends SubprocessError {
    constructor(cmd, timeout, ...args) {
      const named = takeKw(args) ?? {};
      super(cmd, timeout);
      this.cmd = cmd;
      this.timeout = timeout;
      this.output = this.stdout = args[0] ?? named.output ?? null;
      this.stderr = args[1] ?? named.stderr ?? null;
    }
  },
);
export const CalledProcessError = cls(
  class CalledProcessError extends SubprocessError {
    constructor(returncode, cmd, ...args) {
      const named = takeKw(args) ?? {};
      super(returncode, cmd);
      this.returncode = returncode;
      this.cmd = cmd;
      this.output = this.stdout = args[0] ?? named.output ?? null;
      this.stderr = args[1] ?? named.stderr ?? null;
    }
    __str__() {
      return `Command '${reprOf(this.cmd)}' returned non-zero exit status ${this.returncode}.`;
    }
  },
);
export const CompletedProcess = cls(
  class CompletedProcess {
    constructor(args, returncode, ...rest) {
      const named = takeKw(rest) ?? {};
      this.args = args;
      this.returncode = returncode;
      this.stdout = rest[0] ?? named.stdout ?? null;
      this.stderr = rest[1] ?? named.stderr ?? null;
    }
    check_returncode() {
      if (this.returncode) throw new CalledProcessError(this.returncode, this.args, kw({ output: this.stdout, stderr: this.stderr }));
    }
  },
);
const command = (args) => String(Array.isArray(args) ? args[0] : args);
export const run = (args) => {
  const error = new FileNotFoundError(2, 'No such file or directory', command(args));
  error.stub = 'subprocess';
  throw error;
};
export const Popen = run;
export const check_output = run;
export const call = run;
export const check_call = run;
