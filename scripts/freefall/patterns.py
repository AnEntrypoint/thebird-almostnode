import marshal
import re
import sys
from array import array
from unittest.mock import MagicMock
import _sre

known = {}
made, assembled = re._compiler.compile, _sre.compile


def compile(pattern, flags=0):
    def keep(same, settled, code, *groups):
        known[pattern, int(flags)] = (int(settled), array('I', code).tobytes(), *groups)
        return assembled(same, settled, code, *groups)
    _sre.compile = keep
    return made(pattern, flags)


re._compiler.compile = compile
sys.path.insert(0, sys.argv[1])
sys.modules.update({name: MagicMock() for name in ['PIL', 'PIL.Image', 'PIL.ImageDraw']})

import freefall.cli
import freefall.server

with open(f'{sys.argv[1]}/patterns', 'wb') as file:
    marshal.dump((_sre.MAGIC, known), file)
print(f'{len(known)} patterns')
