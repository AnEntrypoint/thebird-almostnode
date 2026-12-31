import argparse
import ast
import json
import pathlib
import posixpath
import re
import shutil
import sys

ROOTS = ['freefall', 'freefall.server', 'freefall.commands', 'freefall.config', 'freefall.providers._http', 'freefall.providers', 'freefall.decide', 'freefall.brain.tips']

REFLECTED = ('freefall.providers.', 'freefall.brain.tips.', 'freefall.live.')
OVERRIDDEN = ['freefall.private_dir']

SCANNED = ('freefall.brain.tips',)

SKIPPED = ['freefall.__main__', 'freefall._lazy', 'freefall._win32', 'freefall.accounts', 'freefall.act.ax', 'freefall.act.interrupt_win', 'freefall.act.windows', 'freefall.bench_live', 'freefall.capture.backends', 'freefall.capture.displays', 'freefall.mcp', 'freefall.providers.chatgpt', 'freefall.providers.winacl', 'freefall.update']

RUNTIME = {
    'asyncio': 'asyncio', 'base64': 'base64', 'bisect': 'bisect', 'codecs': 'codecs', 'collections': 'collections', 'contextlib': 'contextlib', 'copy': 'copy', 'dataclasses': 'dataclasses', 'datetime': 'datetime', 'functools': 'functools', 'hashlib': 'hashlib', 'hmac': 'hmac', 'http': 'http', 'httpx': 'httpx', 'importlib': 'importlib', 'inspect': 'inspect', 'io': 'io', 'ipaddress': 'ipaddress', 'itertools': 'itertools', 'json': 'json', 'logging': 'logging', 'math': 'math', 'msgpack': 'msgpack', 'ntpath': 'ntpath', 'operator': 'operator', 'os': 'os', 'pathlib': 'pathlib', 'pkgutil': 'pkgutil', 'platform': 'platform', 'random': 'random', 're': 're', 'secrets': 'secrets', 'shlex': 'shlex', 'shutil': 'shutil', 'socket': 'socket', 'sqlite3': 'sqlite3', 'ssl': 'ssl', 'stat': 'stat', 'statistics': 'statistics', 'struct': 'struct', 'subprocess': 'subprocess', 'sys': 'sys', 'tempfile': 'tempfile', 'textwrap': 'textwrap', 'threading': 'threading', 'time': 'time', 'tomllib': 'tomllib', 'traceback': 'traceback', 'types': 'types', 'unicodedata': 'unicodedata', 'urllib': 'urllib', 'uuid': 'uuid', 'wave': 'wave', 'weakref': 'weakref', 'websockets': 'websockets', 'PIL': 'pil', 'ctypes': 'ctypes', 'fcntl': 'fcntl', 'msvcrt': 'platformonly', 'winreg': 'platformonly', 'termios': 'platformonly', 'errno': 'errno', 'atexit': 'atexit', 'array': 'array', 'binascii': 'binascii', 'argparse': 'argparse', 'certifi': 'certifi', 'sounddevice': 'platformonly', 'numpy': 'platformonly', 'typing': 'typing', 'glob': 'glob', 'mcp': 'platformonly', 'Quartz': 'platformonly', 'AppKit': 'platformonly', 'Foundation': 'platformonly', 'ApplicationServices': 'platformonly', 'objc': 'platformonly',
}

TYPE_ONLY = {'__future__'}

PARTIAL = {'freefall.cli': ('_key_vendor', '_key_vendors', 'APP_KEYS_ENV', 'PLANNER_STT', 'KEY_ENV_FOR', '_vendor_has_key', '_voice_language_report', 'serve_notes')}

EXCEPTIONS = {'BaseException', 'Exception', 'GeneratorExit', 'KeyboardInterrupt', 'SystemExit', 'ArithmeticError', 'ZeroDivisionError', 'OverflowError', 'AssertionError', 'AttributeError', 'EOFError', 'ImportError', 'ModuleNotFoundError', 'LookupError', 'IndexError', 'KeyError', 'MemoryError', 'NameError', 'OSError', 'BlockingIOError', 'ChildProcessError', 'ConnectionError', 'BrokenPipeError', 'ConnectionAbortedError', 'ConnectionRefusedError', 'ConnectionResetError', 'FileExistsError', 'FileNotFoundError', 'InterruptedError', 'IsADirectoryError', 'NotADirectoryError', 'PermissionError', 'ProcessLookupError', 'TimeoutError', 'RuntimeError', 'NotImplementedError', 'RecursionError', 'StopIteration', 'StopAsyncIteration', 'TypeError', 'ValueError', 'UnicodeError', 'UnicodeDecodeError', 'UnicodeEncodeError', 'SyntaxError', 'IOError'}

BUILTINS = EXCEPTIONS | {'abs', 'all', 'any', 'ascii', 'bool', 'bytearray', 'bytes', 'bin', 'callable', 'chr', 'classmethod', 'dict', 'dir', 'divmod', 'oct', 'enumerate', 'filter', 'float', 'format', 'frozenset', 'getattr', 'globals', 'hasattr', 'hash', 'hex', 'id', 'input', 'int', 'isinstance', 'issubclass', 'iter', 'len', 'list', 'map', 'max', 'memoryview', 'min', 'next', 'object', 'open', 'ord', 'pow', 'print', 'range', 'repr', 'reversed', 'round', 'set', 'setattr', 'delattr', 'slice', 'sorted', 'str', 'sum', 'tuple', 'type', 'vars', 'zip', 'anext', 'aiter', 'NotImplemented', 'Ellipsis', '__import__'}

BUILTIN_RENAMES = {'iter': 'iterator', 'slice': 'sliceOf', 'set': 'setOf_', 'IOError': 'OSError', 'super': 'super_'}

DISPATCHED = {'split', 'rsplit', 'splitlines', 'strip', 'lstrip', 'rstrip', 'lower', 'upper', 'casefold', 'title', 'capitalize', 'swapcase', 'startswith', 'endswith', 'find', 'rfind', 'index', 'rindex', 'count', 'replace', 'join', 'format', 'format_map', 'partition', 'rpartition', 'removeprefix', 'removesuffix', 'isalnum', 'isalpha', 'isdigit', 'isdecimal', 'isnumeric', 'isspace', 'isupper', 'islower', 'isprintable', 'isascii', 'isidentifier', 'translate', 'encode', 'zfill', 'ljust', 'rjust', 'center', 'expandtabs', 'append', 'extend', 'insert', 'pop', 'remove', 'sort', 'reverse', 'clear', 'copy', 'decode', 'hex', 'to_bytes', 'bit_length', 'bit_count', 'is_integer'}

SUBMODULES = {'Image', 'abc', 'asyncio', 'client', 'error', 'etree', 'exceptions', 'frames', 'mock', 'parse', 'path', 'request', 'resources', 'server', 'utils'}

RESERVED = {'arguments', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else', 'enum', 'eval', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'implements', 'import', 'in', 'instanceof', 'interface', 'let', 'new', 'null', 'package', 'private', 'protected', 'public', 'return', 'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield', 'Object', 'Array', 'Math', 'Number', 'String', 'Symbol', 'Map', 'Set', 'JSON', 'Promise', 'Reflect', 'Proxy', 'Error', 'Date', 'RegExp', 'BigInt', 'Boolean', 'Function', 'Infinity', 'NaN', 'globalThis'}

COMPARE = {ast.Lt: 'lt', ast.Gt: 'gt', ast.LtE: 'le', ast.GtE: 'ge'}
BINARY = {ast.Add: ('add', '+'), ast.Sub: ('sub', '-'), ast.Mult: ('mul', '*'), ast.Div: ('truediv', '/'), ast.FloorDiv: ('floordiv', None), ast.Mod: ('mod', None), ast.BitOr: ('or_', None), ast.BitAnd: ('and_', None), ast.BitXor: ('xor', None), ast.LShift: ('lshift', None), ast.RShift: ('rshift', None), ast.Pow: (None, '**')}
INPLACE = {ast.Add: 'iadd', ast.Sub: 'isub', ast.BitOr: 'ior'}
BOOLEAN_CALLS = {'isinstance', 'issubclass', 'hasattr', 'callable', 'any', 'all', 'bool'}
BOOLEAN_METHODS = {'startswith', 'endswith', 'isalnum', 'isalpha', 'isdigit', 'isdecimal', 'isspace', 'isupper', 'islower', 'isprintable', 'isascii'}
DUNDERS = {'__getitem__', '__setitem__', '__contains__', '__len__', '__eq__'}
METHOD_VALUES = {
    'acquire', 'add', 'append', 'call_later', 'call_soon', 'call_soon_threadsafe', 'cancel', 'clear', 'close', 'create_task', 'decode', 'discard', 'done', 'drain', 'emit', 'encode', 'exists',
    'findall', 'finditer', 'flush', 'fullmatch', 'get_nowait', 'glob', 'group', 'is_dir', 'is_file', 'is_set', 'isoformat', 'iterdir', 'join', 'kill', 'match', 'mkdir', 'poll', 'put',
    'put_nowait', 'read', 'read_bytes', 'read_text', 'readline', 'recv', 'release', 'remove', 'rename', 'replace', 'resolve', 'result', 'search', 'send', 'set', 'set_exception',
    'set_result', 'start', 'stat', 'stop', 'sub', 'terminate', 'time', 'timestamp', 'unlink', 'wait', 'write', 'write_bytes', 'write_text',
}
DICT_METHODS = {'__getitem__', '__setitem__', '__contains__', '__len__', '__eq__', 'get', 'items', 'keys', 'values', 'setdefault', 'popitem', 'update', 'move_to_end', 'add', 'discard', 'union', 'intersection', 'difference', 'symmetric_difference', 'issubset', 'issuperset', 'isdisjoint', 'difference_update', 'intersection_update'}


def fail(node, message, module):
    raise SystemExit(f'{module}:{getattr(node, "lineno", "?")}: cannot translate: {message}')


def quote(text):
    out = []
    for ch in text:
        if ch == '"':
            out.append('\\"')
        elif ch == '\\':
            out.append('\\\\')
        elif ch == '\n':
            out.append('\\n')
        elif ch == '\r':
            out.append('\\r')
        elif ch == '\t':
            out.append('\\t')
        elif ch.isprintable():
            out.append(ch)
        elif ord(ch) < 0x10000:
            out.append('\\u%04x' % ord(ch))
        else:
            out.append('\\u{%x}' % ord(ch))
    return '"' + ''.join(out) + '"'


def ident(name):
    return name + '$' if name in RESERVED else name


def indent(lines):
    return ['  ' + line if line else line for line in lines]


EDITS = {
    'freefall/server/session.py': [(
        """                f = self.ring.newest()
                return dict(
                    jpeg=f.b64(),
                    seq=f.seq,""",
        """                f = self.ring.newest()
                table = await self.elements.wait_for(f.seq, f.width, f.height) if self.takes_tables else None
                return dict(
                    jpeg=f.b64(),
                    elements=table.lines() if table else [],
                    seq=f.seq,""",
    )],
}


def edited(name, text):
    for find, replacement in EDITS.get(name, ()):
        if text.count(find) != 1:
            raise SystemExit(f'{name} no longer matches its edit')
        text = text.replace(find, replacement)
    return text


class Source:
    def __init__(self, root):
        self.root = pathlib.Path(root)

    def path(self, module):
        base = self.root.joinpath(*module.split('.'))
        if base.with_suffix('.py').exists():
            return base.with_suffix('.py')
        if (base / '__init__.py').exists():
            return base / '__init__.py'
        return None

    def is_package(self, module):
        p = self.path(module)
        return p is not None and p.name == '__init__.py'


def matches(module, names):
    return any(module == n or module.startswith(n + '.') for n in names)


def lazy_map(tree, module):
    out = {}
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and getattr(node.func, 'id', None) == 'lazy_exports':
            table = node.args[2]
            for key, value in zip(table.keys, table.values):
                if key is None:
                    for name in ast.literal_eval(value.args[0]):
                        out[name] = module + '.' + ast.literal_eval(value.args[1]).lstrip('.')
                else:
                    out[key.value] = module + '.' + value.value.lstrip('.')
    return out


def defines(node):
    if isinstance(node, ast.FunctionDef):
        return node.name
    targets = node.targets if isinstance(node, ast.Assign) else [node.target] if isinstance(node, ast.AnnAssign) else []
    return targets[0].id if len(targets) == 1 and isinstance(targets[0], ast.Name) else None


def partial(tree, module):
    names = PARTIAL.get(module)
    if names is None:
        return tree
    kept = [n for n in tree.body if defines(n) in names]
    if sorted(defines(n) for n in kept) != sorted(names):
        raise SystemExit(f'{module}: does not define each of {names} once')
    used = {n.id for definition in kept for n in ast.walk(definition) if isinstance(n, ast.Name)}
    imports = []
    for node in tree.body:
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            node.names = [a for a in node.names if (a.asname or a.name.split('.')[0]) in used]
            if node.names:
                imports.append(node)
    tree.body = imports + kept
    return tree


class Program:
    def __init__(self, source):
        self.source = source
        self.trees = {}
        self.lazy = {}
        self.methods = set()
        self.overrides_used = {}
        self.load(ROOTS)

    def load(self, roots):
        source = self.source
        added = {}
        todo = list(roots)
        while todo:
            module = todo.pop()
            if module in self.trees or matches(module, SKIPPED) or matches(module, OVERRIDDEN):
                continue
            path = source.path(module)
            if path is None:
                continue
            tree = partial(ast.parse(edited(path.relative_to(source.root).as_posix(), path.read_text(encoding='utf-8'))), module)
            self.trees[module] = added[module] = tree
            self.lazy[module] = lazy_map(tree, module)
            if source.is_package(module):
                todo.extend(module + '.' + p.stem for p in path.parent.glob('*.py') if p.stem != '__init__' and module in ('freefall.brain.tips', 'freefall.providers', 'freefall.decide', 'freefall.live'))
            if '.' in module:
                todo.append(module.rsplit('.', 1)[0])
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    todo.extend(a.name for a in node.names if a.name.startswith('freefall'))
                elif isinstance(node, ast.ImportFrom):
                    base = self.absolute(node, module)
                    if base.startswith('freefall'):
                        todo.append(base)
                        todo.extend(base + '.' + a.name for a in node.names)
        self.collect_methods(added.values())
        return added

    def collect_methods(self, trees):
        for tree in trees:
            for node in ast.walk(tree):
                if isinstance(node, ast.ClassDef):
                    for child in node.body:
                        if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                            decorators = {ast.unparse(d) for d in child.decorator_list}
                            if 'property' not in decorators and not any(d.endswith('.setter') for d in decorators):
                                self.methods.add(child.name)

    def absolute(self, node, module):
        if not node.level:
            return node.module
        parts = module.split('.')
        if not self.source.is_package(module):
            parts = parts[:-1]
        parts = parts[:len(parts) - node.level + 1]
        return '.'.join(parts + ([node.module] if node.module else []))

    def outfile(self, module):
        parts = module.split('.')[1:]
        if self.source.is_package(module):
            parts = parts + ['__init__']
        return posixpath.join(*parts) + '.js'


ABSENT = {'AppKit', 'ApplicationServices', 'Foundation', 'Quartz', 'mcp', 'msvcrt', 'numpy', 'objc', 'sounddevice', 'winreg'}


def absent(node):
    if isinstance(node, ast.Import):
        return next((a.name for a in node.names if a.name.split('.')[0] in ABSENT), None)
    if node.level == 0 and node.module and node.module.split('.')[0] in ABSENT:
        return node.module
    return None


def no_module(name):
    return f'throw new $.ModuleNotFoundError({quote(f"No module named {name!r}")});'


def literal(node):
    if isinstance(node, ast.UnaryOp):
        node = node.operand
    return isinstance(node, ast.Constant) or (isinstance(node, ast.Tuple) and not node.elts)


def captured(captures, code):
    if not captures:
        return code
    return f'(({", ".join(name for name, _ in captures)}) => {code})({", ".join(value for _, value in captures)})'


def declared_arguments(tree):
    functions = [n for n in ast.walk(tree) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))]
    dispatching = {}
    for f in functions:
        checks = {ast.unparse(n) for n in ast.walk(f) if isinstance(n, ast.Call)}
        positions = [i for i, a in enumerate(f.args.args) if {f'isinstance({a.arg}, int)', f'isinstance({a.arg}, float)'} <= checks]
        if positions:
            dispatching[f.name] = positions

    def read(node):
        return next((n for n in ast.walk(node) if isinstance(n, ast.Call) and getattr(n.func, 'id', None) == 'getattr' and len(n.args) == 2), None)

    out = {}
    for f in functions:
        assigned = {t.id: read(n.value) for n in ast.walk(f) if isinstance(n, ast.Assign) and read(n.value) for t in n.targets if isinstance(t, ast.Name)}
        for call in ast.walk(f):
            if not isinstance(call, ast.Call) or getattr(call.func, 'id', None) not in dispatching:
                continue
            found = {}
            for i in dispatching[call.func.id]:
                if i < len(call.args):
                    source = assigned.get(call.args[i].id) if isinstance(call.args[i], ast.Name) else read(call.args[i])
                    if source:
                        found[i] = source.args
            if found:
                out[id(call)] = found
    return out


class Scope:
    def __init__(self, kind, parent=None):
        self.kind = kind
        self.parent = parent
        self.names = {}
        self.declared = []
        self.temps = 0
        self.outer = set()
        self.self_name = None
        self.supers = set()

    def function(self):
        s = self
        while s.kind == 'comp':
            s = s.parent
        return s

    def bind(self, name, js=None, declare=True):
        if name in self.outer or name in self.names:
            return
        self.names[name] = js or ident(name)
        if declare:
            self.declared.append(self.names[name])

    def lookup(self, name):
        s = self
        while s:
            if name in s.names:
                return s.names[name]
            s = s.parent
        return None

    def temp(self):
        f = self.function()
        f.temps += 1
        name = f'$t{f.temps}'
        f.declared.append(name)
        return name


def stored_names(body):
    names, globals_, nonlocals = [], set(), set()

    def visit(node):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            names.append(node.name)
            return
        if isinstance(node, ast.Lambda):
            return
        if isinstance(node, (ast.ListComp, ast.SetComp, ast.GeneratorExp, ast.DictComp)):
            for child in ast.walk(node):
                if isinstance(child, ast.NamedExpr):
                    names.append(child.target.id)
            return
        if isinstance(node, ast.Global):
            globals_.update(node.names)
        elif isinstance(node, ast.Nonlocal):
            nonlocals.update(node.names)
        elif isinstance(node, ast.Name) and isinstance(node.ctx, (ast.Store, ast.Del)):
            names.append(node.id)
        elif isinstance(node, ast.ExceptHandler) and node.name:
            names.append(node.name)
        elif isinstance(node, ast.MatchAs) and node.name:
            names.append(node.name)
        for child in ast.iter_child_nodes(node):
            visit(child)

    for statement in body:
        visit(statement)
    return names, globals_, nonlocals


def lambda_names(body):
    names, stack = [], [body]
    while stack:
        node = stack.pop()
        if isinstance(node, ast.Lambda):
            continue
        if isinstance(node, ast.NamedExpr):
            names.append(node.target.id)
        stack.extend(ast.iter_child_nodes(node))
    return names, set(), set()


def runtime_names(tree):
    skipped = set()
    for node in ast.walk(tree):
        annotations = []
        if isinstance(node, (ast.arg, ast.AnnAssign)) and node.annotation is not None:
            annotations.append(node.annotation)
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.returns is not None:
            annotations.append(node.returns)
        for annotation in annotations:
            skipped.update(id(n) for n in ast.walk(annotation))
    return {n.id for n in ast.walk(tree) if isinstance(n, ast.Name) and id(n) not in skipped}


def has_yield(node):
    for child in ast.iter_child_nodes(node):
        if isinstance(child, (ast.Yield, ast.YieldFrom)):
            return True
        if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef, ast.Lambda)):
            continue
        if has_yield(child):
            return True
    return False


def has_await(node):
    if isinstance(node, (ast.Await, ast.AsyncFor, ast.AsyncWith)):
        return True
    if isinstance(node, ast.comprehension) and node.is_async:
        return True
    return any(has_await(c) for c in ast.iter_child_nodes(node) if not isinstance(c, (ast.FunctionDef, ast.AsyncFunctionDef, ast.Lambda)))


TYPE_NAMES = {'int', 'str', 'float', 'bool', 'bytes', 'bytearray', 'tuple', 'list', 'dict', 'set', 'frozenset', 'object', 'type', 'Any', 'Callable', 'Awaitable', 'Coroutine', 'Iterable', 'Iterator', 'AsyncIterator', 'Sequence', 'Mapping', 'MutableMapping', 'Literal', 'Optional', 'Union'}


def type_part(node):
    if isinstance(node, ast.Name):
        return node.id in TYPE_NAMES or node.id.lstrip('_')[:1].isupper() and not node.id.isupper()
    if isinstance(node, ast.Constant):
        return node.value is None or node.value is Ellipsis or isinstance(node.value, str)
    if isinstance(node, ast.Attribute):
        return node.attr[:1].isupper() and not node.attr.isupper()
    if isinstance(node, (ast.Tuple, ast.List)):
        return all(type_part(n) for n in node.elts)
    return is_alias(node)


def is_alias(node):
    if isinstance(node, ast.Subscript):
        return isinstance(node.value, ast.Name) and node.value.id in TYPE_NAMES and type_part(node.slice)
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.BitOr):
        sides = (node.left, node.right)
        return any(isinstance(n, ast.Constant) and n.value is None for n in sides) and all(type_part(n) for n in sides) or all(isinstance(n, ast.Name) and n.id in TYPE_NAMES for n in sides)
    return False


class Module:
    capture_count = 0
    captures = ()
    typed_calls = {}

    def __init__(self, program, module):
        self.p = program
        self.module = module
        self.tree = program.trees[module]
        self.out = program.outfile(module)
        self.imports = {}
        self.module_refs = set()
        self.exports = []
        self.scope = Scope('module')
        self.used_runtime = set()
        self.used_names = runtime_names(self.tree)
        self.uses_globals = False
        self.typed_calls = declared_arguments(self.tree)

    def rel(self, target):
        path = posixpath.relpath(target, posixpath.dirname(self.out) or '.')
        return path if path.startswith('.') else './' + path

    def app_path(self, module):
        if matches(module, OVERRIDDEN):
            parts = module.split('.')[1:]
            self.p.overrides_used.setdefault(module, set())
            if False:
                parts = parts + ['__init__']
            return self.rel(posixpath.join('..', 'override', *parts) + '.js')
        if module not in self.p.trees:
            raise SystemExit(f'{self.module}: imports {module}, which is neither translated nor overridden')
        return self.rel(self.p.outfile(module))

    def runtime_path(self, name):
        return self.rel(posixpath.join('..', 'py', name + '.js'))

    def namespace(self, path, alias):
        key = ('*', path)
        if key not in self.imports:
            self.imports[key] = self.unique(alias)
        return self.imports[key]

    def named(self, path, name, alias):
        key = (name, path)
        if key not in self.imports:
            self.imports[key] = self.unique(alias)
        return self.imports[key]

    def unique(self, alias):
        base = ident(alias)
        taken = set(self.imports.values()) | set(self.scope.names.values())
        name, n = base, 1
        while name in taken:
            n += 1
            name = f'{base}${n}'
        return name

    def is_module(self, module):
        return self.p.source.path(module) is not None or matches(module, OVERRIDDEN)

    def resolve_import(self, module, name):
        if module.startswith('freefall'):
            if self.p.source.path(module + '.' + name) is not None or matches(module + '.' + name, OVERRIDDEN) and module in ('freefall',):
                return ('module', module + '.' + name)
            if name in self.p.lazy.get(module, {}):
                return ('name', self.p.lazy[module][name])
            if module in self.p.trees and self.p.source.is_package(module):
                for node in self.p.trees[module].body:
                    if isinstance(node, ast.ImportFrom):
                        base = self.p.absolute(node, module)
                        for a in node.names:
                            if (a.asname or a.name) == name:
                                return self.resolve_import(base, a.name)
            if module in self.p.trees:
                origin = self.origin(module, name)
                if origin:
                    return self.resolve_import(*origin)
            return ('name', module)
        return ('name', module)

    def origin(self, module, name):
        defined, imported = False, None

        def visit(body):
            nonlocal defined, imported
            for node in body:
                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                    defined = defined or node.name == name
                elif isinstance(node, (ast.Assign, ast.AnnAssign)):
                    targets = node.targets if isinstance(node, ast.Assign) else [node.target]
                    defined = defined or any(isinstance(n, ast.Name) and n.id == name for t in targets for n in ast.walk(t))
                elif isinstance(node, ast.ImportFrom):
                    base = self.p.absolute(node, module)
                    for a in node.names:
                        if (a.asname or a.name) == name and base.startswith('freefall'):
                            imported = (base, a.name)
                elif isinstance(node, (ast.If, ast.Try)):
                    visit([c for c in ast.iter_child_nodes(node) if isinstance(c, ast.stmt)])

        visit(self.p.trees[module].body)
        return None if defined else imported

    def importing(self, node, scope, lazy):
        out = []
        target = scope.function()
        if lazy and absent(node):
            found = f'$.installed({quote(absent(node))})'
            lines = []
            for a in node.names:
                alias = a.asname or a.name.split('.')[0]
                target.bind(alias)
                value = found if isinstance(node, ast.Import) else f'$.getattr({found}, {quote(a.name)})'
                lines.append(f'{target.lookup(alias)} = {value};')
            return lines
        if isinstance(node, ast.Import):
            for a in node.names:
                alias = a.asname or a.name.split('.')[0]
                module = a.name if a.asname else a.name.split('.')[0]
                if module == 'typing' or module == '__future__':
                    continue
                if module.startswith('freefall'):
                    if not a.asname:
                        fail(node, 'import freefall.x without alias', self.module)
                    if lazy:
                        target.bind(alias)
                        out.append(f'{target.lookup(alias)} = $.module({quote(module)});')
                    else:
                        self.scope.names[alias] = self.namespace(self.app_path(module), alias)
                        self.module_refs.add(self.scope.names[alias])
                else:
                    root = a.name.split('.')[0]
                    js = self.namespace(self.runtime_path(RUNTIME.get(root, 'platformonly')), root)
                    if a.asname and '.' in a.name:
                        js = js + '.' + '.'.join(a.name.split('.')[1:])
                    self.module_refs.add(js)
                    out.extend(self.alias(target, alias, js))
            return out
        base = self.p.absolute(node, self.module)
        if base == 'collections.abc':
            base = 'typing'
        if base in TYPE_ONLY or base == 'dataclasses' and all(a.name in ('dataclass', 'field') for a in node.names):
            return out
        for a in node.names:
            alias = a.asname or a.name
            if not self.p.source.is_package(self.module) and alias not in self.used_names:
                continue
            if base.startswith('freefall'):
                if base == 'freefall._lazy':
                    continue
                kind, where = self.resolve_import(base, a.name)
                if lazy:
                    target.bind(alias)
                    value = f'$.module({quote(where)})' + ('' if kind == 'module' else f'.{a.name}')
                    out.append(f'{target.lookup(alias)} = {value};')
                    if kind == 'module':
                        self.module_refs.add(target.lookup(alias))
                elif kind == 'module':
                    self.scope.names[alias] = self.namespace(self.app_path(where), alias)
                    self.module_refs.add(self.scope.names[alias])
                else:
                    self.scope.names[alias] = self.named(self.app_path(where), a.name, alias)
            elif base == 'dataclasses' and a.name in ('dataclass', 'field'):
                continue
            else:
                root, *rest = base.split('.')
                path = self.runtime_path(RUNTIME.get(root, 'platformonly'))
                if rest:
                    ns = self.named(path, rest[0], rest[0])
                    js = f'{ns}.{a.name}'
                elif (base, a.name) in {('PIL', 'Image'), ('PIL', 'ImageChops'), ('PIL', 'ImageStat'), ('PIL', 'ImageDraw'), ('urllib', 'parse'), ('urllib', 'request'), ('importlib', 'resources'), ('collections', 'abc')}:
                    js = self.named(path, a.name, alias)
                    self.module_refs.add(js)
                else:
                    js = self.named(path, a.name, alias)
                out.extend(self.alias(target, alias, js))
        return out

    def alias(self, target, name, js):
        if name in target.outer:
            return [f'{target.lookup(name)} = {js};']
        target.names[name] = js
        return []

    def translate(self):
        names, _, _ = stored_names(self.tree.body)
        names = names + [n for node in ast.walk(self.tree) if isinstance(node, ast.Global) for n in node.names if n not in names]
        top = []

        def walk_top(body):
            for node in body:
                if isinstance(node, (ast.Import, ast.ImportFrom)):
                    top.append(node)
                elif isinstance(node, ast.If) and ast.unparse(node.test).endswith('TYPE_CHECKING'):
                    continue
                elif isinstance(node, (ast.If, ast.Try)):
                    for child in ast.iter_child_nodes(node):
                        if isinstance(child, ast.stmt):
                            walk_top([child])
                        elif isinstance(child, ast.excepthandler):
                            walk_top(child.body)

        walk_top(self.tree.body)
        reassigned = {n.id for stmt in self.tree.body for n in ast.walk(stmt) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Store) and not isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))}
        self.shadowed = {}
        guarded = {id(n) for stmt in self.tree.body if isinstance(stmt, (ast.If, ast.Try)) for n in ast.walk(stmt) if isinstance(n, (ast.Import, ast.ImportFrom))}
        for node in top:
            if id(node) in guarded and absent(node):
                self.shadowed[id(node)] = [(None, absent(node))]
                continue
            self.importing(node, self.scope, False)
            for a in node.names:
                alias = a.asname or a.name.split('.')[0]
                if alias in reassigned and alias in self.scope.names:
                    self.shadowed.setdefault(id(node), []).append((alias, self.scope.names[alias]))
                    self.scope.names[alias] = ident(alias)
        for key, value in list(self.imports.items()):
            if value in {ident(n) for n in reassigned}:
                renamed = value + '$import'
                self.imports[key] = renamed
                for entries in self.shadowed.values():
                    for i, (alias, js) in enumerate(entries):
                        if js == value:
                            entries[i] = (alias, renamed)
        for name in names:
            if name not in self.scope.names:
                self.scope.names[name] = ident(name)
        lines = []
        functions, variables = [], []
        defined = [node.name for node in self.tree.body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))]
        self.redefined = {name for name in defined if defined.count(name) > 1}
        for node in self.tree.body:
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and not node.decorator_list and node.name not in self.redefined:
                functions.append(node.name)
        for name in names:
            js = ident(name)
            if self.scope.names.get(name) == js and name not in functions and js not in variables:
                variables.append(js)
        for node in self.tree.body:
            lines.extend(self.statement(node, self.scope, True))
        head = ['import * as $ from ' + quote(self.runtime_path('rt')) + ';']
        if 'm' in self.used_runtime:
            head.append('import * as $m from ' + quote(self.runtime_path('methods')) + ';')
        if 'aio' in self.used_runtime:
            head.append('import * as $aio from ' + quote(self.runtime_path('asyncio')) + ';')
        grouped = {}
        for (name, path), alias in self.imports.items():
            if name == '*':
                head.append(f'import * as {alias} from {quote(path)};')
            else:
                grouped.setdefault(path, []).append(name if name == alias else f'{name} as {alias}')
        for path, items in grouped.items():
            head.append('import { ' + ', '.join(items) + ' } from ' + quote(path) + ';')
        if self.module in SCANNED:
            found = sorted(m for m in self.p.trees if m.rsplit('.', 1)[0] == self.module)
            head.append('import { register } from ' + quote(self.runtime_path('registry')) + ';')
            head.extend(f'import * as $sub{i} from {quote(self.app_path(m))};' for i, m in enumerate(found))
            head.extend(f'register({quote(m)}, $sub{i});' for i, m in enumerate(found))
        declared = variables + [d for d in self.scope.declared if d not in variables and d not in functions]
        body = []
        body.append(f'export const __name__ = {quote(self.module)};')
        if declared:
            body.append('export let ' + ', '.join(declared) + ';')
        body.extend(lines)
        exported = [ident(n) for n in functions]
        settable = [n for n in exported + declared if not n.startswith('$')]
        if settable:
            body.append('export const $set = (name, value) => {')
            body.append('  switch (name) {')
            for n in settable:
                body.append(f'    case {quote(n)}: {n} = value; break;')
            body.append('    default: throw new $.AttributeError(name);')
            body.append('  }')
            body.append('};')
        if self.uses_globals:
            entries = ', '.join(f'[{quote(n)}, {n}]' for n in settable)
            body.append('function $globals() {')
            body.append(f'  const view = $.dictOf(...[{entries}].filter(([, value]) => value !== undefined));')
            body.append('  view.update = (other) => { for (const [name, value] of $.iter(other.items())) $set(name, value); };')
            body.append('  return view;')
            body.append('}')
        return '\n'.join(head + body) + '\n'

    def block(self, body, scope):
        out = []
        for node in body:
            out.extend(self.statement(node, scope, False))
        return out

    def shadow(self, node):
        return [no_module(js) if alias is None else f'{ident(alias)} = {js};' for alias, js in self.shadowed.get(id(node), [])]

    def statement(self, node, scope, top):
        method = getattr(self, 's_' + type(node).__name__, None)
        if method is None:
            fail(node, type(node).__name__, self.module)
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            return method(node, scope, top)
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            return self.shadow(node) if scope.kind == 'module' else self.importing(node, scope, True)
        return method(node, scope)

    def s_Import(self, node, scope):
        return []

    s_ImportFrom = s_Import

    def s_Pass(self, node, scope):
        return []

    def s_Global(self, node, scope):
        return []

    s_Nonlocal = s_Global

    def s_Break(self, node, scope):
        flag = self.loop_flags[-1] if self.loop_flags else None
        return [f'{flag} = true;', 'break;'] if flag else ['break;']

    def s_Continue(self, node, scope):
        return ['continue;']

    loop_flags = []

    def s_Expr(self, node, scope):
        if isinstance(node.value, ast.Constant):
            return []
        code = self.expr(node.value, scope)
        if code.startswith('(yield'):
            return [code[1:-1] + ';']
        if code.startswith('function') or code.startswith('{'):
            code = f'({code})'
        return [code + ';']

    def s_Return(self, node, scope):
        return ['return ' + (self.expr(node.value, scope) if node.value else 'null') + ';']

    def assign_to(self, target, value, scope):
        if isinstance(target, ast.Name):
            return [f'{self.name(target.id, scope, target)} = {value};']
        if isinstance(target, ast.Attribute):
            if self.is_module_expr(target.value, scope):
                return [f'$.setattr({self.expr(target.value, scope)}, {quote(target.attr)}, {value});']
            return [f'{self.expr(target.value, scope)}.{target.attr} = {value};']
        if isinstance(target, ast.Subscript):
            obj = self.expr(target.value, scope)
            if isinstance(target.slice, ast.Slice):
                lo, hi = (self.expr(x, scope) if x else 'null' for x in (target.slice.lower, target.slice.upper))
                step = f', {self.expr(target.slice.step, scope)}' if target.slice.step else ''
                return [f'$.setSlice({obj}, {lo}, {hi}, {value}{step});']
            return [f'$.setitem({obj}, {self.expr(target.slice, scope)}, {value});']
        if isinstance(target, (ast.Tuple, ast.List)):
            elements = target.elts
            star = next((i for i, e in enumerate(elements) if isinstance(e, ast.Starred)), None)
            simple = all(isinstance(e.value if isinstance(e, ast.Starred) else e, ast.Name) or (isinstance(e, ast.Attribute) and not self.is_module_expr(e.value, scope)) for e in elements)
            source = f'$.unpack({value}, {len(elements)})' if star is None else f'$.unpackStar({value}, {star}, {len(elements) - star - 1})'
            if simple:
                pattern = []
                for e in elements:
                    e = e.value if isinstance(e, ast.Starred) else e
                    pattern.append(self.name(e.id, scope, e) if isinstance(e, ast.Name) else f'{self.expr(e.value, scope)}.{e.attr}')
                return [f'[{", ".join(pattern)}] = {source};']
            temp = scope.temp()
            out = [f'{temp} = {source};']
            for i, e in enumerate(elements):
                out.extend(self.assign_to(e.value if isinstance(e, ast.Starred) else e, f'{temp}[{i}]', scope))
            return out
        fail(target, 'assignment target ' + type(target).__name__, self.module)

    def s_Assign(self, node, scope):
        if isinstance(node.value, ast.Call) and getattr(node.value.func, 'id', None) == 'lazy_exports':
            return []
        if scope.kind == 'module' and is_alias(node.value):
            return [line for target in node.targets for line in self.assign_to(target, 'null', scope)]
        value = self.expr(node.value, scope)
        if len(node.targets) == 1:
            return self.assign_to(node.targets[0], value, scope)
        temp = scope.temp()
        out = [f'{temp} = {value};']
        for target in node.targets:
            out.extend(self.assign_to(target, temp, scope))
        return out

    def s_AnnAssign(self, node, scope):
        if node.value is None:
            return []
        return self.assign_to(node.target, self.expr(node.value, scope), scope)

    def s_AugAssign(self, node, scope):
        op = type(node.op)
        value = self.expr(node.value, scope)
        numeric = isinstance(node.value, ast.Constant) and isinstance(node.value.value, (int, float)) and not isinstance(node.value.value, bool)

        def combined(current):
            if op in (ast.Add, ast.Sub) and numeric:
                return f'{current} {BINARY[op][1]} {value}'
            if op in INPLACE:
                return f'$.{INPLACE[op]}({current}, {value})'
            name, symbol = BINARY[op]
            if op is ast.Mod:
                return f'$.mod({current}, {value}, $.percent)'
            return f'$.{name}({current}, {value})' if name else f'{current} {symbol} {value}'

        target = node.target
        if isinstance(target, ast.Name):
            name = self.name(target.id, scope, target)
            if op in (ast.Add, ast.Sub) and numeric:
                return [f'{name} {BINARY[op][1]}= {value};']
            return [f'{name} = {combined(name)};']
        out = []
        if isinstance(target, ast.Attribute):
            obj = self.expr(target.value, scope)
            if self.is_module_expr(target.value, scope):
                return [f'$.setattr({obj}, {quote(target.attr)}, {combined(f"{obj}.{target.attr}")});']
            if not isinstance(target.value, ast.Name):
                temp = scope.temp()
                out.append(f'{temp} = {obj};')
                obj = temp
            return out + [f'{obj}.{target.attr} = {combined(f"{obj}.{target.attr}")};']
        obj = self.expr(target.value, scope)
        key = self.expr(target.slice, scope)
        if not isinstance(target.value, ast.Name):
            temp = scope.temp()
            out.append(f'{temp} = {obj};')
            obj = temp
        if not isinstance(target.slice, (ast.Name, ast.Constant)):
            temp = scope.temp()
            out.append(f'{temp} = {key};')
            key = temp
        return out + [f'$.setitem({obj}, {key}, {combined(f"$.getitem({obj}, {key})")});']

    def s_Delete(self, node, scope):
        out = []
        for target in node.targets:
            if isinstance(target, ast.Name):
                out.append(f'{self.name(target.id, scope, target)} = undefined;')
            elif isinstance(target, ast.Attribute):
                out.append(f'delete {self.expr(target.value, scope)}.{target.attr};')
            elif isinstance(target.slice, ast.Slice):
                lo, hi = (self.expr(x, scope) if x else 'null' for x in (target.slice.lower, target.slice.upper))
                step = f', {self.expr(target.slice.step, scope)}' if target.slice.step else ''
                out.append(f'$.delSlice({self.expr(target.value, scope)}, {lo}, {hi}{step});')
            else:
                out.append(f'$.delitem({self.expr(target.value, scope)}, {self.expr(target.slice, scope)});')
        return out

    def s_If(self, node, scope):
        if ast.unparse(node.test).endswith('TYPE_CHECKING') or ast.unparse(node.test) == "__name__ == '__main__'":
            return self.block(node.orelse, scope)
        out = [f'if ({self.test(node.test, scope)}) {{', *indent(self.block(node.body, scope))]
        orelse = node.orelse
        while len(orelse) == 1 and isinstance(orelse[0], ast.If):
            inner = orelse[0]
            test = self.test(inner.test, scope)
            if '$t' in test and '=' in test:
                break
            out.append(f'}} else if ({test}) {{')
            out.extend(indent(self.block(inner.body, scope)))
            orelse = inner.orelse
        if orelse:
            out.append('} else {')
            out.extend(indent(self.block(orelse, scope)))
        out.append('}')
        return out

    def loop(self, header, node, scope, prefix=()):
        flag = scope.temp() if node.orelse else None
        self.loop_flags = self.loop_flags + [flag]
        body = self.block(node.body, scope)
        self.loop_flags = self.loop_flags[:-1]
        out = [f'{flag} = false;'] if flag else []
        out += [header + ' {', *indent(list(prefix) + body), '}']
        if flag:
            out += [f'if (!{flag}) {{', *indent(self.block(node.orelse, scope)), '}']
        return out

    def target_pattern(self, target, scope):
        if isinstance(target, ast.Name):
            return self.name(target.id, scope, target)
        if isinstance(target, (ast.Tuple, ast.List)):
            last = len(target.elts) - 1
            return '[' + ', '.join(('...' if i == last else '') + self.target_pattern(e.value, scope) if isinstance(e, ast.Starred) else self.target_pattern(e, scope) for i, e in enumerate(target.elts)) + ']'
        if isinstance(target, ast.Attribute) and not self.is_module_expr(target.value, scope):
            return f'{self.expr(target.value, scope)}.{target.attr}'
        fail(target, 'loop target', self.module)

    def starred(self, target, source):
        if isinstance(target, (ast.Tuple, ast.List)):
            star = next((i for i, e in enumerate(target.elts) if isinstance(e, ast.Starred)), None)
            if star is not None and star != len(target.elts) - 1:
                return f'$.starred($.iter({source}), {star}, {len(target.elts) - star - 1})'
        return source

    def s_For(self, node, scope):
        return self.loop(f'for ({self.target_pattern(node.target, scope)} of $.iter({self.starred(node.target, self.expr(node.iter, scope))}))', node, scope)

    def s_AsyncFor(self, node, scope):
        self.used_runtime.add('aio')
        source, step = scope.temp(), scope.temp()
        target = self.target_pattern(node.target, scope)
        out = [f'{source} = $aio.aiter({self.expr(node.iter, scope)});']
        return out + self.loop('while (true)', node, scope, [f'{step} = yield* $aio.anext({source});', f'if ({step}.done) break;', f'{target} = {step}.value;'])

    def s_While(self, node, scope):
        if isinstance(node.test, ast.Constant) and node.test.value:
            return self.loop('while (true)', node, scope)
        return self.loop(f'while ({self.test(node.test, scope)})', node, scope)

    def manager_calls(self, item, manager, asynchronous):
        if asynchronous:
            return f'(yield* {manager}.__aenter__())', lambda a: f'yield* {manager}.__aexit__({a})', True
        return f'$.enter({manager})', lambda a: f'{manager}.__exit__({a})', False

    def s_With(self, node, scope, asynchronous=False):
        def nest(items):
            if not items:
                return self.block(node.body, scope)
            item = items[0]
            manager, ok, error = scope.temp(), scope.temp(), f'$e{scope.temp()[2:]}'
            enter, leave, delegated = self.manager_calls(item, manager, asynchronous)
            out = [f'{manager} = {self.expr(item.context_expr, scope)};']
            if item.optional_vars:
                out.extend(self.assign_to(item.optional_vars, enter, scope))
            else:
                out.append((enter[1:-1] if delegated else enter) + ';')
            caught = leave(f'$.exc({error}).constructor, $.exc({error}), null')
            caught = f'({caught})' if delegated else caught
            out += [f'{ok} = true;', 'try {', *indent(nest(items[1:])), f'}} catch ({error}) {{', f'  {ok} = false;', f'  if (!$.t({caught})) throw {error};', '} finally {', f'  if ({ok}) {leave("null, null, null")};', '}']
            return out

        return nest(node.items)

    def s_AsyncWith(self, node, scope):
        return self.s_With(node, scope, True)

    def s_Raise(self, node, scope):
        if node.exc is None:
            return ['throw $e;']
        value = self.expr(node.exc, scope)
        if node.cause is not None:
            return [f'throw $.thrown({value}, {self.expr(node.cause, scope)});']
        if isinstance(node.exc, ast.Call):
            return [f'throw {value};']
        return [f'throw $.thrown({value});']

    def s_Assert(self, node, scope):
        message = self.expr(node.msg, scope) if node.msg else ''
        return [f'if (!{self.test(node.test, scope)}) throw $.AssertionError({message});']

    def s_Try(self, node, scope):
        body = self.block(node.body, scope)
        out = []
        flag = scope.temp() if node.orelse else None
        if node.handlers:
            raw = f'$e{scope.temp()[2:]}'
            if flag:
                out.append(f'{flag} = false;')
                body = body + [f'{flag} = true;']
            out += ['try {', *indent(body), f'}} catch ({raw}) {{', f'  const $e = $.exc({raw});']
            chain = []
            bare = False
            for i, handler in enumerate(node.handlers):
                if handler.type is None:
                    test = None
                    bare = True
                else:
                    types = handler.type.elts if isinstance(handler.type, ast.Tuple) else [handler.type]
                    test = ' || '.join(f'$.isinstance($e, {self.expr(t, scope)})' for t in types)
                inner = []
                if handler.name:
                    inner.append(f'{self.name(handler.name, scope, handler)} = $e;')
                inner += self.block(handler.body, scope)
                if test is None:
                    chain.append(('else {' if chain else '{', inner))
                else:
                    chain.append((f'else if ({test}) {{' if chain else f'if ({test}) {{', inner))
            if not bare:
                chain.append(('else {', [f'throw {raw};']))
            rendered = []
            for i, (head, inner) in enumerate(chain):
                if i:
                    rendered[-1] = '} ' + head
                else:
                    rendered.append(head)
                rendered.extend(indent(inner))
                rendered.append('}')
            out += indent(rendered) + ['}']
            if flag:
                out += [f'if ({flag}) {{', *indent(self.block(node.orelse, scope)), '}']
        else:
            out = body
        if node.finalbody:
            out = ['try {', *indent(out), '} finally {', *indent(self.block(node.finalbody, scope)), '}']
        return out

    def s_Match(self, node, scope):
        subject = scope.temp()
        out = [f'{subject} = {self.expr(node.subject, scope)};']
        first = True
        for case in node.cases:
            test, binds = self.pattern(case.pattern, subject, scope)
            if case.guard:
                if binds:
                    fail(case.pattern, 'guard with binding', self.module)
                guard = self.test(case.guard, scope)
                test = guard if test is None else f'{test} && {guard}'
            head = ('if' if first else '} else if') + f' ({test if test is not None else "true"}) {{'
            if test is None and not first:
                head = '} else {'
            out.append(head)
            out.extend(indent(binds + self.block(case.body, scope)))
            first = False
        out.append('}')
        return out

    def pattern(self, pattern, subject, scope):
        if isinstance(pattern, ast.MatchValue):
            return f'$.eq({subject}, {self.expr(pattern.value, scope)})', []
        if isinstance(pattern, ast.MatchSingleton):
            return f'{subject} === {self.expr(ast.Constant(pattern.value), scope)}', []
        if isinstance(pattern, ast.MatchOr):
            tests = [self.pattern(p, subject, scope)[0] for p in pattern.patterns]
            return '(' + ' || '.join(tests) + ')', []
        if isinstance(pattern, ast.MatchAs):
            test, binds = (None, []) if pattern.pattern is None else self.pattern(pattern.pattern, subject, scope)
            if pattern.name:
                binds = binds + [f'{self.name(pattern.name, scope, pattern)} = {subject};']
            return test, binds
        fail(pattern, 'match pattern ' + type(pattern).__name__, self.module)

    def function_parts(self, node, scope, method=False, kind='function', default_scope=None):
        inner = Scope('function', scope)
        args = node.args
        positional = args.posonlyargs + args.args
        params = list(positional)
        static = kind == 'static'
        self_param = None
        if method and not static and params:
            self_param = params.pop(0)
        elif method and not static and args.vararg:
            fail(node, 'method without self', self.module)
        every = [a.arg for a in params] + ([args.vararg.arg] if args.vararg else []) + [a.arg for a in args.kwonlyargs] + ([args.kwarg.arg] if args.kwarg else [])
        for name in every:
            inner.bind(name, declare=False)
        if self_param:
            inner.self_name = self_param.arg
            inner.names[self_param.arg] = ident(self_param.arg)
        body_names = lambda_names(node.body) if isinstance(node, ast.Lambda) else stored_names(node.body)
        if body_names:
            names, globals_, nonlocals = body_names
            inner.outer = globals_ | nonlocals
            for name in names:
                inner.bind(name)
        defaults = {}
        for a, d in zip(reversed(positional), reversed(args.defaults)):
            defaults[a.arg] = d
        for a, d in zip(args.kwonlyargs, args.kw_defaults):
            if d is not None:
                defaults[a.arg] = d
        names_js = [ident(n) for n in every]
        prologue = []
        if args.vararg or args.kwarg or args.kwonlyargs:
            signature = '...$args'
            pos = [quote(a.arg) for a in params]
            kwonly = [quote(a.arg) for a in args.kwonlyargs]
            prologue.append(f'let [{", ".join(names_js)}] = $.params($args, [{", ".join(pos)}], {"true" if args.vararg else "false"}, [{", ".join(kwonly)}], {"true" if args.kwarg else "false"});')
        else:
            signature = ', '.join(names_js)
            if params:
                pos = ', '.join(quote(a.arg) for a in params)
                prologue.append(f'if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [{", ".join(names_js)}] = $.bindKw(arguments, [{pos}]);')
        inner.captures = []
        attributes = getattr(default_scope, 'attributes', set())
        for name in every:
            if name not in defaults:
                continue
            default = defaults[name]
            value = self.expr(default, default_scope or scope)
            if not literal(default) and not attributes & {n.id for n in ast.walk(default) if isinstance(n, ast.Name)}:
                self.capture_count += 1
                capture = f'$default{self.capture_count}_{name}'
                inner.captures.append((capture, value))
                value = capture
            prologue.append(f'if ({ident(name)} === undefined) {ident(name)} = {value};')
        return inner, signature, prologue, self_param

    def function_body(self, node, inner, self_param, cls_value=None):
        saved = self.loop_flags
        self.loop_flags = []
        body = self.block(node.body, inner)
        self.loop_flags = saved
        head = []
        if self_param:
            head.append(f'const {ident(self_param.arg)} = {cls_value or "this"};')
        if inner.declared:
            head.append('let ' + ', '.join(inner.declared) + ';')
        return head + body

    def function_code(self, node, scope, method, kind, default_scope=None):
        inner, signature, prologue, self_param = self.function_parts(node, scope, method, kind, default_scope)
        asynchronous = isinstance(node, ast.AsyncFunctionDef)
        generator = has_yield(node)
        cls_value = 'this.__class__ ?? this' if kind == 'classmethod' else None
        body = self.function_body(node, inner, self_param, cls_value)
        star = '*' if asynchronous or generator else ''
        supers = [f'const $super_{name} = (...args) => super.{name}(...args);' for name in sorted(inner.supers)]
        prologue = prologue + supers
        if asynchronous and generator:
            self.used_runtime.add('aio')
            body = ['return $aio.agen((function* () {', *indent(body), '}).call(this));']
            star = ''
        self.captures = inner.captures
        return star, signature, prologue + body

    def decorate(self, node, value, scope):
        for decorator in reversed(node.decorator_list):
            text = ast.unparse(decorator)
            if text in ('property', 'staticmethod', 'classmethod', 'runtime_checkable') or text.endswith('.setter') or text.startswith('dataclass'):
                continue
            value = f'{self.expr(decorator, scope)}({value})'
        return value

    def s_FunctionDef(self, node, scope, top):
        star, signature, body = self.function_code(node, scope, False, 'function')
        captures = self.captures
        name = self.name(node.name, scope, node)
        lines = [f'function{star} {name}({signature}) {{', *indent(body), '}']
        if top and not node.decorator_list and node.name not in self.redefined:
            return [f'const {capture} = {value};' for capture, value in captures] + ['export ' + lines[0]] + lines[1:]
        opening, closing = captured(captures, '\x00').split('\x00') if captures else ('', '')
        if not node.decorator_list:
            return [f'{name} = {opening}{lines[0]}'] + lines[1:-1] + ['}' + closing + ';']
        first = f'function{star} {name}({signature}) {{'
        wrapped = self.decorate(node, '\x00', scope).split('\x00')
        return [f'{name} = {wrapped[0]}{opening}{first}'] + lines[1:-1] + ['}' + closing + wrapped[1] + ';']

    s_AsyncFunctionDef = s_FunctionDef

    def s_ClassDef(self, node, scope, top):
        name = self.name(node.name, scope, node)
        dataclass = next((d for d in node.decorator_list if ast.unparse(d).startswith('dataclass')), None)
        bases = [b for b in node.bases if ast.unparse(b) not in ('object',) and not ast.unparse(b).startswith('Protocol')]
        if len(bases) > 1:
            fail(node, 'multiple bases', self.module)
        if bases:
            base_text = ast.unparse(bases[0])
            base = {'str': '$.StrSubclass', 'list': '$.ListSubclass'}.get(base_text) or self.expr(bases[0], scope)
        else:
            base = '$.PyObject'
        members, after, fields = [], [], []
        class_scope = Scope('class', scope)
        class_scope.attributes = {n.id for child in node.body if isinstance(child, (ast.Assign, ast.AnnAssign)) for target in (child.targets if isinstance(child, ast.Assign) else [child.target]) for n in ast.walk(target) if isinstance(n, ast.Name)}
        hoisted = []
        for child in node.body:
            if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                decorators = [ast.unparse(d) for d in child.decorator_list]
                setter = any(d.endswith('.setter') for d in decorators)
                kind = 'static' if 'staticmethod' in decorators else 'classmethod' if 'classmethod' in decorators else 'method'
                prefix = 'get ' if 'property' in decorators else 'set ' if setter else ''
                star, signature, body = self.function_code(child, scope, True, kind, class_scope)
                hoisted.extend(f'const {capture} = {value};' for capture, value in self.captures)
                if prefix:
                    signature = signature if setter else ''
                    if not setter:
                        body = [l for l in body if not l.startswith('if (arguments.length')]
                    if isinstance(child, ast.AsyncFunctionDef):
                        fail(child, 'async property', self.module)
                static = 'static ' if kind == 'static' else ''
                key = child.name
                if key == 'constructor':
                    fail(child, 'method named constructor', self.module)
                members.extend([f'{static}{prefix}{star}{key}({signature}) {{', *indent(body), '}'])
                if kind == 'static':
                    after.append(f'$.staticmethod({name}, {quote(key)});')
                if kind == 'classmethod':
                    after.append(f'$.classmethod({name}, {quote(key)});')
                rest = [d for d in child.decorator_list if ast.unparse(d) not in ('property', 'staticmethod', 'classmethod') and not ast.unparse(d).endswith('.setter')]
                for d in reversed(rest):
                    after.append(f'$.decorate({name}, {quote(key)}, {self.expr(d, scope)});')
            elif isinstance(child, ast.AnnAssign) and dataclass is not None and 'ClassVar' not in ast.unparse(child.annotation):
                fields.append(self.field(child, scope))
            elif isinstance(child, (ast.Assign, ast.AnnAssign)):
                if child.value is None:
                    continue
                targets = child.targets if isinstance(child, ast.Assign) else [child.target]
                value = self.expr(child.value, class_scope)
                for target in targets:
                    unpacked = isinstance(target, (ast.Tuple, ast.List))
                    elements = target.elts if unpacked else [target]
                    if not all(isinstance(e, ast.Name) for e in elements):
                        fail(child, 'class attribute target', self.module)
                    source = value
                    if unpacked:
                        source = scope.temp()
                        after.append(f'{source} = $.unpack({value}, {len(elements)});')
                    for i, element in enumerate(elements):
                        after.append(f'$.classattr({name}, {quote(element.id)}, {source + f"[{i}]" if unpacked else source});')
                        class_scope.names[element.id] = f'{name}.{element.id}'
            elif isinstance(child, ast.ClassDef):
                holder = Scope('function', scope)
                holder.names[child.name] = scope.temp()
                after.extend(self.s_ClassDef(child, holder, False))
                after.append(f'$.classattr({name}, {quote(child.name)}, {holder.names[child.name]});')
                class_scope.names[child.name] = f'{name}.{child.name}'
            elif isinstance(child, ast.Expr) and isinstance(child.value, ast.Constant) or isinstance(child, ast.Pass):
                continue
            else:
                fail(child, 'class body ' + type(child).__name__, self.module)
        js_name = ident(node.name)
        lines = [f'{name} = $.cls(class {js_name} extends {base} {{', *indent(members), '});']
        after.append(f'{name}.__module__ = {quote(self.module)};')
        if any(ast.unparse(d) == 'runtime_checkable' for d in node.decorator_list):
            members = [c.target.id for c in node.body if isinstance(c, ast.AnnAssign) and isinstance(c.target, ast.Name)]
            members += [c.name for c in node.body if isinstance(c, (ast.FunctionDef, ast.AsyncFunctionDef)) and not c.name.startswith('__')]
            after.append(f'{name}.__protocol__ = {json.dumps(members)};')
            after.append(f'{name}.__runtime_protocol__ = true;')
        if self.module.startswith(REFLECTED):
            init = next((c for c in node.body if isinstance(c, ast.FunctionDef) and c.name == '__init__'), None)
            if init is not None:
                params = [a.arg for a in (init.args.posonlyargs + init.args.args)[1:] + init.args.kwonlyargs]
                after.append(f'{name}.__params__ = {json.dumps(params)};')
        if dataclass is not None:
            options = {}
            if isinstance(dataclass, ast.Call):
                options = {k.arg: ast.literal_eval(k.value) for k in dataclass.keywords}
            floats = [c.target.id for c in node.body if isinstance(c, ast.AnnAssign) and ast.unparse(c.annotation) in ('float', 'float | None', 'Optional[float]')]
            if floats:
                options['floats'] = floats
            after.insert(0, f'$.dataclass({name}, [{", ".join(fields)}], {json.dumps(options)});')
        wrapped = [d for d in node.decorator_list if d is not dataclass and ast.unparse(d) not in ('runtime_checkable',)]
        for d in reversed(wrapped):
            after.append(f'{name} = {self.expr(d, scope)}({name});')
        return hoisted + lines + after

    def field(self, node, scope):
        key = quote(node.target.id)
        value = node.value
        if value is None:
            return f'[{key}]'
        if isinstance(value, ast.Call) and ast.unparse(value.func).split('.')[-1] == 'field':
            options = {k.arg: k.value for k in value.keywords}
            flags = []
            for flag in ('compare', 'repr', 'init'):
                if flag in options and not ast.literal_eval(options[flag]):
                    flags.append(f'{flag}: false')
            extra = f', {{ {", ".join(flags)} }}' if flags else ''
            if 'default_factory' in options:
                return f'[{key}, null, () => $.call({self.expr(options["default_factory"], scope)}){extra}]'
            if 'default' in options:
                return f'[{key}, {self.expr(options["default"], scope)}, null{extra}]'
            return f'[{key}, undefined, null{extra}]'
        if isinstance(value, ast.Constant):
            return f'[{key}, {self.expr(value, scope)}]'
        return f'[{key}, {self.expr(value, scope)}]'

    def name(self, name, scope, node):
        found = scope.lookup(name)
        if found is not None:
            return found
        if name == '__name__':
            return quote(self.module)
        if name == '__file__':
            return quote('/opt/freefall/' + self.module.replace('.', '/') + '.py')
        if name == '__spec__':
            return '$.moduleSpec(' + quote(self.module) + ')'
        if name == '__package__':
            return quote(self.module if self.p.source.is_package(self.module) else self.module.rsplit('.', 1)[0])
        if name == '__path__':
            return '[' + quote(self.module) + ']'
        if name in BUILTINS:
            return '$.' + BUILTIN_RENAMES.get(name, name)
        fail(node, f'unknown name {name}', self.module)

    def test(self, node, scope):
        if isinstance(node, ast.BoolOp):
            joiner = ' && ' if isinstance(node.op, ast.And) else ' || '
            return '(' + joiner.join(self.test(v, scope) for v in node.values) + ')'
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.Not):
            return '!' + self.test(node.operand, scope)
        if self.boolean(node):
            return self.expr(node, scope)
        return f'$.t({self.expr(node, scope)})'

    def boolean(self, node):
        if isinstance(node, ast.Compare):
            return True
        if isinstance(node, ast.Constant):
            return isinstance(node.value, bool)
        if isinstance(node, ast.UnaryOp):
            return isinstance(node.op, ast.Not)
        if isinstance(node, ast.BoolOp):
            return all(self.boolean(v) for v in node.values)
        if isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name):
                return node.func.id in BOOLEAN_CALLS
            if isinstance(node.func, ast.Attribute):
                return node.func.attr in BOOLEAN_METHODS
        return False

    def expr(self, node, scope):
        method = getattr(self, 'e_' + type(node).__name__, None)
        if method is None:
            fail(node, type(node).__name__, self.module)
        return method(node, scope)

    def e_Constant(self, node, scope):
        v = node.value
        if v is None:
            return 'null'
        if v is True:
            return 'true'
        if v is False:
            return 'false'
        if v is Ellipsis:
            return '$.Ellipsis'
        if isinstance(v, str):
            return quote(v)
        if isinstance(v, bytes):
            return f'$.bytesLit({quote(v.decode("latin-1"))})'
        if isinstance(v, int):
            if abs(v) > 2 ** 53:
                fail(node, 'large integer', self.module)
            return str(v)
        if isinstance(v, float):
            if v == float('inf'):
                return 'Infinity'
            return repr(v)
        fail(node, 'constant', self.module)

    def e_Name(self, node, scope):
        return self.name(node.id, scope, node)

    def is_module_expr(self, node, scope):
        if isinstance(node, ast.Name):
            found = scope.lookup(node.id)
            return found in self.module_refs
        if isinstance(node, ast.Attribute):
            if node.attr == 'path' and ast.unparse(node.value).lstrip('_') != 'os':
                return False
            return node.attr in SUBMODULES and self.is_module_expr(node.value, scope)
        return False

    def e_Attribute(self, node, scope):
        value = self.expr(node.value, scope)
        if node.attr == '__dict__':
            return f'$.attrs({value})'
        if isinstance(node.value, ast.Constant) and isinstance(node.value.value, (int, float)):
            value = f'({value})'
        attr = node.attr
        if not self.is_module_expr(node.value, scope) and (attr in self.p.methods or attr in DISPATCHED or attr in DICT_METHODS or attr in METHOD_VALUES and isinstance(node.ctx, ast.Load)):
            return f'$.attr({value}, {quote(attr)})'
        return f'{value}.{attr}'

    def arguments(self, node, scope):
        out = []
        for a in node.args:
            if isinstance(a, ast.Starred):
                out.append(f'...$.spread({self.expr(a.value, scope)})')
            else:
                out.append(self.expr(a, scope))
        if node.keywords:
            pairs = []
            for k in node.keywords:
                if k.arg is None:
                    pairs.append(f'...$.obj({self.expr(k.value, scope)})')
                else:
                    value = self.expr(k.value, scope)
                    pairs.append(k.arg if value == k.arg else f'{k.arg}: {value}')
            out.append('$.kw({ ' + ', '.join(pairs) + ' })')
        return out

    def e_Call(self, node, scope):
        func = node.func
        if isinstance(func, ast.Attribute) and isinstance(func.value, ast.Call) and getattr(func.value.func, 'id', None) == 'super':
            args = ', '.join(self.arguments(node, scope))
            owner = scope.function()
            if scope.kind == 'comp' or getattr(owner, 'agen', False):
                owner.supers.add(func.attr)
                return f'$super_{func.attr}({args})'
            return f'super.{func.attr}({args})'
        if isinstance(func, ast.Name) and func.id == 'super':
            fail(node, 'bare super()', self.module)
        if isinstance(func, ast.Name) and func.id == 'globals' and not node.args:
            self.uses_globals = True
            return '$globals()'
        if isinstance(func, ast.Name) and func.id == 'cast' and len(node.args) == 2:
            return self.expr(node.args[1], scope)
        args = self.arguments(node, scope)
        for i, (owner, key) in self.typed_calls.get(id(node), {}).items():
            args[i] = f'$.declared({args[i]}, {self.expr(owner, scope)}, {self.expr(key, scope)})'
        if isinstance(func, ast.Attribute):
            receiver = self.expr(func.value, scope)
            if isinstance(func.value, ast.Constant) and isinstance(func.value.value, (int, float)):
                receiver = f'({receiver})'
            own = isinstance(func.value, ast.Name) and scope.function().self_name == func.value.id
            if func.attr == 'close' and not args and not own and not self.is_module_expr(func.value, scope):
                return f'$.close({receiver})'
            if func.attr in DUNDERS and not own and not self.is_module_expr(func.value, scope):
                return f'$.attr({receiver}, {quote(func.attr)})({", ".join(args)})'
            if func.attr in DISPATCHED and not own and not self.is_module_expr(func.value, scope) and not (isinstance(func.value, ast.Name) and func.value.id in BUILTINS and scope.lookup(func.value.id) is None):
                self.used_runtime.add('m')
                return f'$m.{func.attr}({", ".join([receiver] + args)})'
            return f'{receiver}.{func.attr}({", ".join(args)})'
        callee = self.expr(func, scope)
        if isinstance(func, (ast.Lambda, ast.IfExp, ast.BoolOp)):
            callee = f'({callee})'
        return f'{callee}({", ".join(args)})'

    def e_Await(self, node, scope):
        return f'(yield* {self.expr(node.value, scope)})'

    def e_Yield(self, node, scope):
        value = self.expr(node.value, scope) if node.value else 'null'
        owner = scope.function()
        if owner.is_async_generator:
            self.used_runtime.add('aio')
            return f'(yield $aio.item({value}))'
        return f'(yield {value})'

    def e_YieldFrom(self, node, scope):
        return f'(yield* $.iter({self.expr(node.value, scope)}))'

    def e_BoolOp(self, node, scope):
        if self.boolean(node):
            return self.test(node, scope)
        conjunction = isinstance(node.op, ast.And)
        out = self.expr(node.values[-1], scope)
        for value in reversed(node.values[:-1]):
            temp = scope.temp()
            code = self.expr(value, scope)
            out = f'($.t({temp} = {code}) ? {out} : {temp})' if conjunction else f'($.t({temp} = {code}) ? {temp} : {out})'
        return out

    def e_UnaryOp(self, node, scope):
        if isinstance(node.op, ast.Not):
            return '!' + self.test(node.operand, scope)
        if isinstance(node.operand, ast.Constant) and isinstance(node.operand.value, (int, float)):
            return ('-' if isinstance(node.op, ast.USub) else '') + self.expr(node.operand, scope)
        name = {ast.USub: 'neg', ast.Invert: 'invert'}.get(type(node.op))
        if name is None:
            return self.expr(node.operand, scope)
        return f'$.{name}({self.expr(node.operand, scope)})'

    def numeric(self, node):
        if isinstance(node, ast.Constant):
            return isinstance(node.value, (int, float)) and not isinstance(node.value, bool)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
            return node.func.id in ('len', 'int', 'float', 'ord')
        if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Add, ast.Sub, ast.Mult)):
            return self.numeric(node.left) and self.numeric(node.right)
        return False

    def e_BinOp(self, node, scope):
        left, right = self.expr(node.left, scope), self.expr(node.right, scope)
        op = type(node.op)
        if op is ast.Mod:
            if isinstance(node.left, ast.Constant) and isinstance(node.left.value, str):
                return f'$.percent({left}, {right})'
            return f'$.mod({left}, {right}, $.percent)'
        name, symbol = BINARY[op]
        if name is None or op in (ast.Add, ast.Sub, ast.Mult) and self.numeric(node.left) and self.numeric(node.right):
            return f'({left} {symbol} {right})'
        return f'$.{name}({left}, {right})'

    def e_Compare(self, node, scope):
        parts = []
        left = self.expr(node.left, scope)
        for i, (op, comparator) in enumerate(zip(node.ops, node.comparators)):
            right = self.expr(comparator, scope)
            following = i < len(node.ops) - 1
            if following and not isinstance(comparator, (ast.Name, ast.Constant)):
                temp = scope.temp()
                right, saved = f'({temp} = {right})', temp
            else:
                saved = right
            none = isinstance(comparator, ast.Constant) and comparator.value is None
            if isinstance(op, ast.Is):
                parts.append(f'({left} == null)' if none else f'({left} === {right})')
            elif isinstance(op, ast.IsNot):
                parts.append(f'({left} != null)' if none else f'({left} !== {right})')
            elif isinstance(op, ast.Eq):
                parts.append(f'$.eq({left}, {right})')
            elif isinstance(op, ast.NotEq):
                parts.append(f'!$.eq({left}, {right})')
            elif isinstance(op, ast.In):
                parts.append(f'$.in_({left}, {right})')
            elif isinstance(op, ast.NotIn):
                parts.append(f'!$.in_({left}, {right})')
            else:
                parts.append(f'$.{COMPARE[type(op)]}({left}, {right})')
            left = saved
        return parts[0] if len(parts) == 1 else '(' + ' && '.join(parts) + ')'

    def e_IfExp(self, node, scope):
        return f'({self.test(node.test, scope)} ? {self.expr(node.body, scope)} : {self.expr(node.orelse, scope)})'

    def e_NamedExpr(self, node, scope):
        return f'({self.name(node.target.id, scope, node)} = {self.expr(node.value, scope)})'

    def e_Lambda(self, node, scope):
        inner, signature, prologue, _ = self.function_parts(node, scope)
        body = self.expr(node.body, inner)
        prologue = [l for l in prologue if not l.startswith('if (arguments.length')]
        if inner.declared:
            prologue = ['let ' + ', '.join(inner.declared) + ';'] + prologue
        if prologue:
            return captured(inner.captures, f'(({signature}) => {{ {" ".join(prologue)} return {body}; }})')
        if body.startswith('{'):
            body = f'({body})'
        return f'(({signature}) => {body})'

    def e_Starred(self, node, scope):
        return f'...$.spread({self.expr(node.value, scope)})'

    def e_List(self, node, scope):
        return '[' + ', '.join(self.expr(e, scope) for e in node.elts) + ']'

    def e_Tuple(self, node, scope):
        return '$.tup(' + ', '.join(self.expr(e, scope) for e in node.elts) + ')'

    def e_Set(self, node, scope):
        return '$.setOf(' + ', '.join(self.expr(e, scope) for e in node.elts) + ')'

    def e_Dict(self, node, scope):
        pairs = []
        for key, value in zip(node.keys, node.values):
            if key is None:
                pairs.append(f'...$.pairs({self.expr(value, scope)})')
            else:
                pairs.append(f'[{self.expr(key, scope)}, {self.expr(value, scope)}]')
        return '$.dictOf(' + ', '.join(pairs) + ')'

    def comprehension(self, node, scope, init, push, lazy=False):
        inner = Scope('comp', scope)
        for generator in node.generators:
            for child in ast.walk(generator.target):
                if isinstance(child, ast.Name) and isinstance(child.ctx, ast.Store):
                    inner.names[child.id] = ident(child.id)
        lines = []
        depth = []
        first = None
        for i, generator in enumerate(node.generators):
            source = self.starred(generator.target, self.expr(generator.iter, scope if i == 0 else inner))
            if i == 0 and lazy:
                first = source if generator.is_async else f'$.iter({source})'
                source = '$first'
            seen = []

            def unique(match):
                word = match.group(0)
                if word in seen:
                    seen.append(word)
                    return '$dup' + str(len(seen))
                seen.append(word)
                return word

            target = re.sub(r'[^\[\], .]+', unique, self.target_pattern(generator.target, inner))
            if generator.is_async:
                self.used_runtime.add('aio')
                lines.append(f'for (const $a{i} = $aio.aiter({source}); ;) {{')
                lines.append(f'const $n{i} = yield* $aio.anext($a{i});')
                lines.append(f'if ($n{i}.done) break;')
                lines.append(f'const {target} = $n{i}.value;')
            else:
                iterable = f'$.iter({source})'
                bound = {child.id for child in ast.walk(generator.target) if isinstance(child, ast.Name) and isinstance(child.ctx, ast.Store)}
                if source != '$first' and any(isinstance(child, ast.Name) and child.id in bound for child in ast.walk(generator.iter)):
                    lines.append(f'const $it{i} = {iterable};')
                    iterable = f'$it{i}'
                lines.append(f'for (const {target} of {iterable}) {{')
            depth.append('}')
            for condition in generator.ifs:
                test = self.test(condition, inner)
                lines.append(f'if (!{test}) continue;')
        lines.append(push(inner))
        lines.extend(reversed(depth))
        awaits = has_await(node)
        if lazy:
            inside = node.generators[1:] + node.generators[0].ifs + [node.generators[0].target, node.elt]
            if node.generators[0].is_async or any(has_await(n) for n in inside):
                fail(node, 'await in generator expression', self.module)
            return '(function* ($first) { ' + ' '.join(lines) + f' }})({first})'
        body = f'const $r = {init}; ' + ' '.join(lines) + ' return $r;'
        if awaits:
            return f'(yield* (function* () {{ {body} }}).call(this))'
        return f'(() => {{ {body} }})()'

    def e_ListComp(self, node, scope):
        return self.comprehension(node, scope, '[]', lambda s: f'$r.push({self.expr(node.elt, s)});')

    def e_SetComp(self, node, scope):
        return self.comprehension(node, scope, '$.setOf()', lambda s: f'$r.add({self.expr(node.elt, s)});')

    def e_DictComp(self, node, scope):
        return self.comprehension(node, scope, '$.dictOf()', lambda s: f'$r.set({self.expr(node.key, s)}, {self.expr(node.value, s)});')

    def e_GeneratorExp(self, node, scope):
        return self.comprehension(node, scope, None, lambda s: f'yield {self.expr(node.elt, s)};', True)

    def e_JoinedStr(self, node, scope):
        parts = []
        for value in node.values:
            if isinstance(value, ast.Constant):
                parts.append(quote(value.value))
            else:
                parts.append(self.expr(value, scope))
        if not parts:
            return '""'
        return parts[0] if len(parts) == 1 else '(' + ' + '.join(parts) + ')'

    def e_FormattedValue(self, node, scope):
        value = self.expr(node.value, scope)
        spec = self.expr(node.format_spec, scope) if node.format_spec else None
        conversion = {115: 's', 114: 'r', 97: 'a'}.get(node.conversion)
        if spec is None and conversion is None:
            return f'$.fmt({value})'
        args = [value, spec or '""'] + ([quote(conversion)] if conversion else [])
        return f'$.fmt({", ".join(args)})'

    def e_Subscript(self, node, scope):
        value = self.expr(node.value, scope)
        if isinstance(node.slice, ast.Slice):
            s = node.slice
            lo, hi, step = (self.expr(x, scope) if x else None for x in (s.lower, s.upper, s.step))
            args = [value, lo or 'null', hi or 'null'] + ([step] if step else [])
            while len(args) > 2 and args[-1] == 'null':
                args.pop()
            return f'$.slice({", ".join(args)})'
        return f'$.getitem({value}, {self.expr(node.slice, scope)})'


def mark_async_generators():
    def get(self):
        s = self.function()
        return getattr(s, 'agen', False)

    Scope.is_async_generator = property(get)
    original = Module.function_parts

    def function_parts(self, node, scope, method=False, kind='function', default_scope=None):
        inner, signature, prologue, self_param = original(self, node, scope, method, kind, default_scope)
        inner.agen = isinstance(node, ast.AsyncFunctionDef) and has_yield(node)
        return inner, signature, prologue, self_param

    Module.function_parts = function_parts


mark_async_generators()


def index(program):
    lines = ['import { register } from "../py/registry.js";']
    names = sorted(program.trees) + sorted(program.overrides_used)
    for i, module in enumerate(names):
        if module in program.trees:
            path = './' + program.outfile(module)
        else:
            parts = module.split('.')[1:]
            if False:
                parts = parts + ['__init__']
            path = posixpath.join('..', 'override', *parts) + '.js'
        lines.append(f'import * as m{i} from {quote(path)};')
    for i, module in enumerate(names):
        lines.append(f'register({quote(module)}, m{i});')
    lines.append('export { module } from "../py/registry.js";')
    return '\n'.join(lines) + '\n'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('source')
    parser.add_argument('output')
    parser.add_argument('--only')
    args = parser.parse_args()
    source = Source(pathlib.Path(args.source) / 'src')
    program = Program(source)
    out = pathlib.Path(args.output)
    if out.exists():
        shutil.rmtree(out)
    errors = []
    for module in sorted(program.trees):
        if args.only and module != args.only:
            continue
        try:
            code = Module(program, module).translate()
        except SystemExit as error:
            errors.append(str(error))
            continue
        target = out / program.outfile(module)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(code, encoding='utf-8')
    (out / 'index.js').write_text(index(program), encoding='utf-8')
    for path in (source.root / 'freefall').glob('*.json'):
        shutil.copy(path, out / path.name)
    print(f'{len(program.trees)} modules, overrides: {" ".join(sorted(program.overrides_used))}')
    if errors:
        print('\n'.join(errors), file=sys.stderr)
        sys.exit(1)


if __name__ == '__main__':
    main()
