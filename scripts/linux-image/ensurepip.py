import subprocess
import sys
import sysconfig
from pathlib import Path

prepared = [wheel.with_suffix('') for wheel in Path('/usr/share/python-wheels').glob('pip-*.whl') if wheel.with_suffix('').is_dir()]
packages, programs = (Path(sysconfig.get_path(name)) for name in ('purelib', 'scripts'))

if sys.argv[1:] != ['--upgrade', '--default-pip'] or not prepared or sys.prefix == sys.base_prefix or any(packages.glob('pip*')):
    import ensurepip
    sys.exit(ensurepip._main())

subprocess.run(['cp', '-r', '--preserve=timestamps', f'{prepared[0]}/site-packages/.', packages], check=True)
PLAIN = ' ' not in sys.executable and len(sys.executable) < 125
start = f'#!{sys.executable}' if PLAIN else f"#!/bin/sh\n'''exec' \"{sys.executable}\" \"$0\" \"$@\"\n' '''"
for program in (prepared[0] / 'bin').iterdir():
    made = programs / program.name
    made.write_text('\n'.join([start, *program.read_text().split('\n')[1:]]))
    made.chmod(0o755)
