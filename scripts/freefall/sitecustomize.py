import marshal
import os
import re
import _sre

with open(os.path.join(os.path.dirname(__file__), 'patterns'), 'rb') as file:
    magic, known = marshal.load(file)

if magic == _sre.MAGIC:
    made = re._compiler.compile

    def compile(pattern, flags=0):
        if (pattern, int(flags)) not in known:
            return made(pattern, flags)
        settled, code, *groups = known[pattern, int(flags)]
        return _sre.compile(pattern, settled, memoryview(code).cast('I').tolist(), *groups)

    re._compiler.compile = compile
