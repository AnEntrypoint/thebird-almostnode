import marshal
import os
import re
from importlib.util import MAGIC_NUMBER
import _sre

with open(os.path.join(os.path.dirname(__file__), 'patterns'), 'rb') as file:
    magic, known, methods = marshal.load(file)

if magic == (_sre.MAGIC, MAGIC_NUMBER):
    import dataclasses
    made = re._compiler.compile

    def compile(pattern, flags=0):
        if (pattern, int(flags)) not in known:
            return made(pattern, flags)
        settled, code, *groups = known[pattern, int(flags)]
        return _sre.compile(pattern, settled, memoryview(code).cast('I').tolist(), *groups)

    re._compiler.compile = compile
    dataclasses.exec = lambda source, *names: exec(methods.get(source, source), *names)
