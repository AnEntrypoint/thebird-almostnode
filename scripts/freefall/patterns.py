import dataclasses
import marshal
import re
import sys
from array import array
from importlib.util import MAGIC_NUMBER
from unittest.mock import MagicMock
import _sre

known = {}
methods = {}
made, assembled = re._compiler.compile, _sre.compile


def compile_pattern(pattern, flags=0):
    def keep(same, settled, code, *groups):
        known[pattern, int(flags)] = (int(settled), array('I', code).tobytes(), *groups)
        return assembled(same, settled, code, *groups)
    _sre.compile = keep
    return made(pattern, flags)


def run_methods(source, *names):
    methods[source] = compile(source, '<string>', 'exec')
    exec(methods[source], *names)


re._compiler.compile = compile_pattern
dataclasses.exec = run_methods
sys.path.insert(0, sys.argv[1])
sys.modules.update({name: MagicMock() for name in ['PIL', 'PIL.Image', 'PIL.ImageDraw']})

import freefall.cli
import freefall.server

freefall.server.session.load_task_modules()

with open(f'{sys.argv[1]}/patterns', 'wb') as file:
    marshal.dump(((_sre.MAGIC, MAGIC_NUMBER), known, methods), file)
print(f'{len(known)} patterns, the methods of {len(methods)} classes')
