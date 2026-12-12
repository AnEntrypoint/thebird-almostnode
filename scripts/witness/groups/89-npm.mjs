import { check, group, terminal } from '../shared.mjs';

group('npm', async () => {
  const installed = await terminal([
    ['run', 'mkdir -p pkgs && cd pkgs && npm init -y > /dev/null'],
    ['run', 'npm install is-odd 2>&1 | tail -2'],
    ['run', 'node -e "console.log(require(\'is-odd\')(3))"'],
    ['run', 'npm ls 2>&1 | tail -3'],
    ['run', 'npm run missing 2>&1 | head -2'],
  ]);
  check('npm install fetches a package from the registry into the workspace and node requires it', /added \d+ packages?/.test(installed.out) && /^true$/m.test(installed.out), installed.out.split('\n').slice(-12).join(' / ').slice(0, 300));
  check('npm ls lists the installed package and 2>&1 redirects are not read as background jobs', /is-odd/.test(installed.out) && !/\[\d+\] started/.test(installed.out), installed.out.split('\n').slice(-8).join(' / ').slice(0, 300));
  const reopened = await terminal([['run', 'cd pkgs && node -e "console.log(require(\'is-odd\')(4))"']], { restart: true });
  check('an installed package survives a browser restart', /^false$/m.test(reopened.out), reopened.out.split('\n').slice(-3).join(' / ').slice(0, 200));
  const scripted = await terminal([
    ['run', 'mkdir -p proj && cd proj && printf \'{"name":"p","version":"1.0.0","scripts":{"hi":"echo hello-from-script"}}\' > package.json'],
    ['run', 'npm run hi 2>&1 | tail -2'],
    ['run', 'npx --version 2>&1 | head -1'],
  ]);
  check('npm run executes a package.json script through the shell', /hello-from-script/.test(scripted.out), scripted.out.split('\n').slice(-6).join(' / ').slice(0, 240));
  const rich = await terminal([
    ['run', 'mkdir -p rich && cd rich && npm init -y > /dev/null'],
    ['run', 'npm install express@4 commander uuid winston 2>&1 | tail -2'],
    ['run', 'node -e "const e=require(\'express\');const a=e();console.log(\'express-\'+typeof a.listen)"'],
    ['run', 'node -e "const {program}=require(\'commander\');console.log(\'commander-\'+typeof program.parse)"'],
    ['run', 'node -e "console.log(\'uuid-\'+require(\'uuid\').v4().length)"'],
    ['run', 'node -e "const w=require(\'winston\');console.log(\'winston-\'+typeof w.createLogger)"'],
    ['run', 'npm ls --depth=0 2>&1 | tail -6'],
    ['run', 'test -f package-lock.json && echo lock-written'],
    ['run', 'npm ci 2>&1 | tail -1'],
    ['run', 'node -e "console.log(\'ci-\'+typeof require(\'express\'))"'],
  ]);
  check('npm installs a deep tree and ES module and legacy-class packages load', /express-function/.test(rich.out) && /commander-function/.test(rich.out) && /uuid-36/.test(rich.out) && /winston-function/.test(rich.out), rich.out.split('\n').slice(-12).join(' / ').slice(0, 300));
  check('npm ls lists top-level packages, writes package-lock.json and npm ci reinstalls from it', /express@4/.test(rich.out) && /lock-written/.test(rich.out) && /ci-function/.test(rich.out), rich.out.split('\n').slice(-8).join(' / ').slice(0, 300));
});
