import argparse
import ast
import copy
import functools
import importlib.util
import json
import pathlib
import re
import posixpath
import sys


def load_translator():
    path = pathlib.Path(__file__).resolve().parent.parent / 'translate.py'
    spec = importlib.util.spec_from_file_location('freefall_translate', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


tr = load_translator()

FUNCTIONS = (ast.FunctionDef, ast.AsyncFunctionDef)
ALIASED = {'websockets.asyncio.client': 'websockets.asyncio', 'websockets.asyncio.server': 'websockets.asyncio'}
SHIMS = {'pytest': 'pytest', 'unittest': 'unittest', 'unittest.mock': 'mock', 'importlib': 'importlib', 'jsonschema': 'jsonschema', 'http.server': 'httpserver', 'socketserver': 'httpserver', 'email.parser': 'email', 'email.policy': 'email'}
RUNTIME_DIR = pathlib.Path(__file__).resolve().parents[3] / 'web' / 'freefall' / 'py'


def has_runtime(root):
    return root in tr.RUNTIME and tr.RUNTIME[root] != 'platformonly' and (RUNTIME_DIR / (tr.RUNTIME[root] + '.js')).exists()


class Tests:
    def __init__(self, root):
        self.root = pathlib.Path(root).resolve()
        self.roots = [self.root / 'tests', self.root / 'scripts', self.root / 'tests' / 'e2e_macos' / 'helpers']
        self.trees = {}
        self.paths = {}
        self.errors = {}
        self.deferred = {}

    def path(self, name):
        for root in self.roots:
            base = root.joinpath(*name.split('.'))
            if base.with_suffix('.py').is_file():
                return base.with_suffix('.py')
            if base.is_dir():
                return base / '__init__.py'
        return None

    def known(self, name):
        return name.split('.')[0] not in ('freefall', 'pytest', 'unittest') and name.split('.')[0] not in tr.RUNTIME and self.path(name) is not None

    def is_package(self, name):
        path = self.path(name)
        return path is not None and path.name == '__init__.py'

    def absolute(self, node, module):
        if not node.level:
            return node.module
        parts = module.split('.')
        if not self.is_package(module):
            parts = parts[:-1]
        parts = parts[:len(parts) - node.level + 1]
        return '.'.join(parts + ([node.module] if node.module else []))

    def imported(self, name):
        for node in ast.walk(self.trees[name]):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    yield alias.name, None
            elif isinstance(node, ast.ImportFrom):
                base = self.absolute(node, name)
                for alias in node.names:
                    yield base, alias.name

    def load(self, names):
        todo = list(names)
        while todo:
            name = todo.pop()
            if name in self.trees:
                continue
            path = self.path(name)
            if path is None:
                continue
            text = path.read_text(encoding='utf-8') if path.is_file() else ''
            try:
                self.trees[name] = ast.parse(text)
            except SyntaxError as error:
                self.errors[name] = f'SyntaxError: {error}'
                continue
            self.paths[name] = path
            for base, attribute in self.imported(name):
                for found in (base, f'{base}.{attribute}' if attribute else None):
                    if found and self.known(found):
                        todo.append(found)
                        if '.' in found:
                            todo.append(found.rsplit('.', 1)[0])

    def freefall_modules(self):
        for name in self.trees:
            for base, attribute in self.imported(name):
                if base and base.split('.')[0] == 'freefall':
                    yield base
                    if attribute:
                        yield f'{base}.{attribute}'


@functools.cache
def own_nodes(function):
    return list(walk_own(function))


@functools.cache
def local_functions(function):
    return {n.name: n for n in own_nodes(function) if isinstance(n, FUNCTIONS)}


@functools.cache
def parameters(function):
    return {a.arg for a in ast.walk(function.args) if isinstance(a, ast.arg)}


def walk_own(function):
    stack = list(function.body)
    while stack:
        node = stack.pop()
        yield node
        if not isinstance(node, (*FUNCTIONS, ast.Lambda, ast.ClassDef)):
            stack.extend(ast.iter_child_nodes(node))


def nested_functions(tree):
    def visit(node, chain):
        for child in ast.iter_child_nodes(node):
            if isinstance(child, FUNCTIONS):
                yield child, chain
                yield from visit(child, chain + [child])
            else:
                yield from visit(child, chain)

    yield from visit(tree, [])


class Blocking:
    def __init__(self, tests):
        self.tests = tests
        self.found = set()
        self.definitions = {name: {n.name: n for n in tree.body if isinstance(n, FUNCTIONS)} for name, tree in tests.trees.items()}
        self.aliases = {name: self.imports(name) for name in tests.trees}
        self.runners = {name: self.runner_names(tree) for name, tree in tests.trees.items()}

    def imports(self, name):
        out = {}
        for node in ast.walk(self.tests.trees[name]):
            if isinstance(node, ast.Import):
                for a in node.names:
                    out[a.asname or a.name.split('.')[0]] = ('module', a.name if a.asname else a.name.split('.')[0])
            elif isinstance(node, ast.ImportFrom):
                base = self.tests.absolute(node, name)
                for a in node.names:
                    full = f'{base}.{a.name}'
                    out[a.asname or a.name] = ('module', full) if full in self.tests.trees else ('name', base, a.name)
        return out

    def runner_names(self, tree):
        out = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.withitem) and isinstance(node.optional_vars, ast.Name) and isinstance(node.context_expr, ast.Call) and ast.unparse(node.context_expr.func) == 'asyncio.Runner':
                out.add(node.optional_vars.id)
            elif isinstance(node, ast.Assign) and isinstance(node.value, ast.Call) and ast.unparse(node.value.func) == 'asyncio.Runner':
                out.update(t.id for t in node.targets if isinstance(t, ast.Name))
        return out

    def blocks(self, definition):
        return definition is not None and id(definition) in self.found

    def called(self, definition):
        if not self.blocks(definition):
            return None
        return 'context' if any(ast.unparse(d).split('.')[-1] == 'contextmanager' for d in definition.decorator_list) else 'call'

    def kind(self, module, call, chain):
        func = call.func
        if isinstance(func, ast.Attribute) and isinstance(func.value, ast.Name):
            owner = func.value.id
            if owner == 'asyncio' and func.attr == 'run':
                return 'run'
            if owner in self.runners[module] and func.attr == 'run':
                return 'runner'
            target = self.aliases[module].get(owner)
            if target and target[0] == 'module':
                return self.called(self.definitions.get(target[1], {}).get(func.attr))
            return None
        if isinstance(func, ast.Name):
            for function in reversed(chain):
                local = local_functions(function)
                if func.id in local:
                    return self.called(local[func.id])
                if func.id in parameters(function):
                    return None
            if func.id in self.definitions[module]:
                return self.called(self.definitions[module][func.id])
            target = self.aliases[module].get(func.id)
            if target and target[0] == 'name':
                if target[1] == 'asyncio' and target[2] == 'run':
                    return 'run'
                return self.called(self.definitions.get(target[1], {}).get(target[2]))
        return None

    def solve(self):
        candidates = [
            (module, function, chain + [function], [n for n in own_nodes(function) if isinstance(n, ast.Call)])
            for module, tree in self.tests.trees.items()
            for function, chain in nested_functions(tree)
            if not isinstance(function, ast.AsyncFunctionDef)
        ]
        changed = True
        while changed:
            changed = False
            for module, function, chain, calls in candidates:
                if id(function) not in self.found and any(self.kind(module, call, chain) for call in calls):
                    self.found.add(id(function))
                    changed = True
        for module, tree in self.tests.trees.items():
            self.mark(module, tree, [])

    def mark(self, module, node, chain):
        for child in ast.iter_child_nodes(node):
            if isinstance(child, ast.Call):
                kind = self.kind(module, child, chain)
                if kind:
                    child.blocking = kind
            self.mark(module, child, chain + [child] if isinstance(child, FUNCTIONS) else chain)


plain_has_await = tr.has_await


def has_await(node):
    if isinstance(node, ast.Call) and getattr(node, 'blocking', None):
        return True
    return plain_has_await(node)


tr.has_await = has_await


class TestModule(tr.Module):
    def __init__(self, program, tests, blocking, name):
        self.p = program
        self.tests = tests
        self.blocking = blocking
        self.module = name
        self.tree = tests.trees[name]
        parts = name.split('.')
        if tests.is_package(name):
            parts = parts + ['__init__']
        self.out = posixpath.join('..', 'tests', *parts) + '.js'
        self.imports = {}
        self.module_refs = set()
        self.exports = []
        self.scope = tr.Scope('module')
        self.used_runtime = set()
        self.used_names = tr.runtime_names(self.tree)
        self.uses_globals = False
        self.import_lines = {}

    def rel(self, target):
        base = '/r/app'
        path = posixpath.relpath(posixpath.normpath(posixpath.join(base, target)), posixpath.dirname(posixpath.normpath(posixpath.join(base, self.out))))
        return path if path.startswith('.') else './' + path

    def shim(self, name):
        return self.namespace(self.rel(f'../shim/{name}.js'), '$shim_' + name)

    def test_module(self, name):
        parts = name.split('.')
        if self.tests.is_package(name):
            parts = parts + ['__init__']
        return self.namespace(self.rel(posixpath.join('..', 'tests', *parts) + '.js'), '$test_' + '_'.join(name.split('.')))

    def freefall(self, name):
        if name in self.p.trees or tr.matches(name, tr.OVERRIDDEN):
            return f'$t.module({tr.quote(name)})'
        reason = 'not translated' if tr.matches(name, tr.SKIPPED) else 'no such module'
        return f'$t.unavailable({tr.quote(name)}, {tr.quote(reason)})'

    def module_value(self, name):
        root = name.split('.')[0]
        if root == 'freefall':
            return self.freefall(name), True
        if name in SHIMS:
            return self.shim(SHIMS[name]), True
        if root in tr.RUNTIME:
            if not has_runtime(root):
                return f'$t.unavailable({tr.quote(name)}, "no runtime module")', False
            value = self.namespace(self.runtime_path(tr.RUNTIME[root]), '$ns_' + root)
            for part in ALIASED.get(name, name).split('.')[1:]:
                value = f'{value}.{part}'
            return value, True
        if name == 'builtins':
            return self.namespace(self.runtime_path('builtins'), '$ns_builtins'), True
        if self.tests.known(name) and name in self.tests.trees:
            return self.test_module(name), True
        return f'$t.unavailable({tr.quote(name)}, "no runtime module")', False

    def member_value(self, base, name):
        full = f'{base}.{name}'
        root = base.split('.')[0]
        if root == 'freefall':
            if self.p.source.path(full) is not None or tr.matches(full, tr.OVERRIDDEN):
                return self.freefall(full), True
            kind, where = self.resolve_import(base, name)
            if kind == 'module':
                return self.freefall(where), True
            if where not in self.p.trees and not tr.matches(where, tr.OVERRIDDEN):
                return self.freefall(where), False
            return f'$t.member({self.freefall(where)}, {tr.quote(name)}, {tr.quote(where)})', False
        if full in self.tests.trees or full in ('unittest.mock',):
            return self.module_value(full)
        value, module = self.module_value(base)
        if value.startswith('$t.unavailable'):
            return value, False
        submodule = (base, name) in {('PIL', 'Image'), ('PIL', 'ImageChops'), ('PIL', 'ImageStat'), ('PIL', 'ImageDraw'), ('urllib', 'parse'), ('urllib', 'request'), ('urllib', 'error'), ('importlib', 'resources'), ('collections', 'abc'), ('http', 'client'), ('websockets', 'exceptions')}
        return f'$t.member({value}, {tr.quote(name)}, {tr.quote(base)})', submodule

    def importing(self, node, scope, lazy):
        target = scope.function()
        bindings = []
        fixtures = False
        if isinstance(node, ast.Import):
            for a in node.names:
                if a.name in ('typing', '__future__'):
                    continue
                if a.asname:
                    bindings.append((a.asname, *self.module_value(a.name)))
                elif '.' in a.name and a.name.split('.')[0] in ('freefall', 'e2e'):
                    root = a.name.split('.')[0]
                    bindings.append((root, f'$t.package({tr.quote(root)})', True))
                else:
                    root = a.name.split('.')[0]
                    bindings.append((root, *self.module_value(root if root not in ('xml', 'email', 'http') else a.name)))
        else:
            base = self.tests.absolute(node, self.module)
            if base in ('__future__', 'typing', 'collections.abc'):
                return []
            fixtures = self.tests.known(base)
            for a in node.names:
                if base == 'dataclasses' and a.name in ('dataclass', 'field'):
                    continue
                bindings.append((a.asname or a.name, *self.member_value(base, a.name)))
        out = []
        for alias, value, module in bindings:
            if not fixtures and not self.tests.is_package(self.module) and alias not in self.used_names:
                continue
            target.bind(alias)
            js = target.lookup(alias)
            if module:
                self.module_refs.add(js)
            out.append(f'{js} = {value};')
        if scope.kind == 'module':
            self.import_lines[id(node)] = out
        return out

    def statement(self, node, scope, top):
        if isinstance(node, (ast.Import, ast.ImportFrom)) and scope.kind == 'module':
            return self.import_lines.get(id(node), [])
        return super().statement(node, scope, top)

    def name(self, name, scope, node):
        if scope.lookup(name) is None:
            if name == '__name__':
                return tr.quote(self.module)
            if name == '__file__':
                return tr.quote(str(self.tests.paths[self.module]))
            if name == '__package__':
                return tr.quote(self.module.rsplit('.', 1)[0] if '.' in self.module else '')
            if name == '__doc__':
                text = ast.get_docstring(self.tree, clean=False)
                return 'null' if text is None else tr.quote(text)
            if name in ('property', 'staticmethod', 'classmethod', 'exec', 'eval', 'compile', 'super', '__build_class__'):
                return f'$t.builtin({tr.quote(name)})'
            if name == '__import__':
                return '$t.import_'
        return super().name(name, scope, node)

    def e_Constant(self, node, scope):
        v = node.value
        if type(v) is int and abs(v) > 2 ** 53:
            return str(v) if int(float(v)) == v else f'Number({tr.quote(str(v))})'
        return super().e_Constant(node, scope)

    def e_GeneratorExp(self, node, scope):
        if not has_await(node):
            return super().e_GeneratorExp(node, scope)
        return self.comprehension(node, scope, '[]', lambda s: f'$r.push({self.expr(node.elt, s)});')

    def meta(self, node, method=False):
        args = node.args
        positional = [a.arg for a in args.posonlyargs + args.args]
        optional = positional[len(positional) - len(args.defaults):] if args.defaults else []
        optional += [a.arg for a, d in zip(args.kwonlyargs, args.kw_defaults) if d is not None]
        return json.dumps({'name': node.name, 'params': positional, 'kwonly': [a.arg for a in args.kwonlyargs], 'optional': optional, 'blocking': id(node) in self.blocking.found, 'generator': tr.has_yield(node), 'async': isinstance(node, ast.AsyncFunctionDef), 'line': node.lineno})

    def function_code(self, node, scope, method, kind, default_scope=None):
        star, signature, body = super().function_code(node, scope, method, kind, default_scope)
        if id(node) in self.blocking.found:
            star = '*'
        return star, signature, body

    def decorate(self, node, value, scope):
        if isinstance(node, FUNCTIONS):
            value = f'$t.sig({value}, {self.meta(node)})'
        return super().decorate(node, value, scope)

    def s_FunctionDef(self, node, scope, top):
        lines = super().s_FunctionDef(node, scope, top)
        if not node.decorator_list:
            lines = lines + [f'$t.sig({self.name(node.name, scope, node)}, {self.meta(node)});']
        return lines

    s_AsyncFunctionDef = s_FunctionDef

    def e_Call(self, node, scope):
        if isinstance(node.func, ast.Attribute) and node.func.attr == 'send' and [ast.unparse(a) for a in node.args] == ['None']:
            return f'$t.send({self.expr(node.func.value, scope)})'
        kind = getattr(node, 'blocking', None)
        if kind == 'run':
            return f'(yield* $t.run({", ".join(self.arguments(node, scope))}))'
        if kind == 'runner':
            return f'(yield* $t.runOn({self.expr(node.func.value, scope)}, {", ".join(self.arguments(node, scope))}))'
        code = super().e_Call(node, scope)
        if kind == 'call':
            return f'(yield* {code})'
        return code

    def manager_calls(self, item, manager, asynchronous):
        if asynchronous or getattr(item.context_expr, 'blocking', None) != 'context':
            return super().manager_calls(item, manager, asynchronous)
        return f'(yield* $t.enterBlocking({manager}))', lambda a: f'yield* $t.exitBlocking({manager}, {a})', True

    def e_Lambda(self, node, scope):
        if not any(getattr(n, 'blocking', None) for n in ast.walk(node.body)):
            return super().e_Lambda(node, scope)
        inner, signature, prologue, _ = self.function_parts(node, scope)
        body = self.expr(node.body, inner)
        if inner.declared:
            prologue = ['let ' + ', '.join(inner.declared) + ';'] + prologue
        return tr.captured(inner.captures, f'(function* ({signature}) {{ {" ".join(prologue)} return {body}; }})')

    def output(self):
        lines = self.translate().split('\n')
        for target in self.tests.deferred.get(self.module, ()):
            path = tr.quote(self.rel(posixpath.join('..', 'tests', *target.split('.')) + '.js'))
            lines = [re.sub(rf'^import \* as (\S+) from {re.escape(path)};$', lambda found: f'const {found[1]} = $t.dotted({tr.quote(target)});', line) for line in lines]
        lines.insert(1, f'import * as $t from {tr.quote(self.rel("../shim/bridge.js"))};')
        order = [n.name for n in self.tree.body if isinstance(n, (*FUNCTIONS, ast.ClassDef))]
        own = self.rel(posixpath.join('..', 'tests', *self.module.split('.'), *(['__init__'] if self.tests.is_package(self.module) else [])) + '.js')
        lines.insert(2, f'import * as $self from {tr.quote(own)};\n$t.register({tr.quote(self.module)}, $self);')
        return '\n'.join(lines) + f'export const $order = {json.dumps(order)};\n'


def collected(tree):
    out = []
    for node in tree.body:
        if isinstance(node, FUNCTIONS) and node.name.startswith('test'):
            out.append(node.name)
        elif isinstance(node, ast.ClassDef):
            tests = [n.name for n in node.body if isinstance(n, FUNCTIONS) and n.name.startswith('test')]
            if tests and (node.name.startswith('Test') or any('TestCase' in ast.unparse(b) for b in node.bases)):
                out.extend(f'{node.name}::{n}' for n in tests)
    return out


def closure(graph, start):
    seen = set()
    todo = [name for name in start if name in graph]
    while todo:
        name = todo.pop()
        if name not in seen:
            seen.add(name)
            todo.extend(graph[name])
    return seen


def import_graph(tests):
    graph = {}
    for name in tests.trees:
        found = set()
        for base, attribute in tests.imported(name):
            full = f'{base}.{attribute}' if attribute else None
            found.add(full if full in tests.trees else base)
        graph[name] = found & set(tests.trees)
    return graph


def late_imports(tests, graph):
    for name, tree in tests.trees.items():
        started = False
        for node in tree.body:
            if not isinstance(node, (ast.Import, ast.ImportFrom)):
                started = started or not (isinstance(node, ast.Expr) and isinstance(node.value, ast.Constant))
                continue
            if not started:
                continue
            base = tests.absolute(node, name) if isinstance(node, ast.ImportFrom) else None
            for alias in node.names:
                full = f'{base}.{alias.name}' if base else alias.name
                target = full if full in tests.trees else base
                if target in graph and name in closure(graph, graph[target]):
                    yield name, target


def aliases(tree):
    return sorted({a.asname or a.name for node in tree.body if isinstance(node, ast.ImportFrom) for a in node.names})


def load_order(pairs):
    order = []
    targets = {target for _, target in pairs}

    def visit(name, seen):
        if name in seen:
            return
        seen.add(name)
        if name not in order:
            order.append(name)
        for user, target in pairs:
            if user == name:
                visit(target, seen)

    for user, _ in sorted(pairs, key=lambda pair: pair[0] in targets):
        visit(user, set())
    return order


def script_uses(root, files):
    scripts = {}
    for path in sorted((root / 'scripts').rglob('*.py')):
        parts = path.relative_to(root / 'scripts').with_suffix('').parts
        if len(parts) == 1 or parts[0] == 'ci':
            scripts['.'.join(parts)] = path
    uses = {}
    for stem in files:
        text = (root / 'tests' / f'{stem}.py').read_text(encoding='utf-8')
        if 'spec_from_file_location' in text:
            uses[stem] = [name for name, path in scripts.items() if re.search(rf'\b{re.escape(path.stem)}\b', text)]
    return uses


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding='utf-8')


def attempt(translate):
    try:
        return translate(), None
    except SystemExit as error:
        return None, str(error)
    except Exception as error:
        return None, f'{type(error).__name__}: {error}'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('source')
    parser.add_argument('output')
    args = parser.parse_args()
    root = pathlib.Path(args.source).resolve()
    out = pathlib.Path(args.output)
    tests = Tests(root)
    files = sorted(p.stem for p in (root / 'tests').glob('test_*.py'))
    uses = script_uses(root, files)
    tests.load(files + ['conftest'] + sorted({name for names in uses.values() for name in names}))
    base = tr.Program(tr.Source(root / 'src'))
    program = copy.copy(base)
    program.trees, program.lazy, program.methods = dict(base.trees), dict(base.lazy), set(base.methods)
    program.overrides_used = dict(base.overrides_used)
    extras = sorted(set(tests.freefall_modules()) - set(base.trees))
    added, error = attempt(lambda: program.load(extras))
    if error:
        raise SystemExit(error)
    program.collect_methods(tests.trees.values())
    manifest = {'app': sorted(base.trees), 'aliases': {name: aliases(tree) for name, tree in base.trees.items()}, 'lazy': {name: names for name, names in base.lazy.items() if names}, 'skipped': sorted(tr.SKIPPED), 'extras': [], 'extraErrors': {}, 'errors': dict(tests.errors), 'files': {}, 'modules': {}}
    for module in sorted(added):
        code, error = attempt(lambda: tr.Module(program, module).translate())
        if error:
            manifest['extraErrors'][module] = error
        else:
            write(out / 'app' / program.outfile(module), code)
            manifest['extras'].append([module, program.outfile(module)])
    for module in manifest['extraErrors']:
        del program.trees[module]
    blocking = Blocking(tests)
    blocking.solve()
    graph = import_graph(tests)
    late = list(late_imports(tests, graph))
    for user, target in late:
        tests.deferred.setdefault(user, []).append(target)
    for name in sorted(tests.trees):
        module = TestModule(program, tests, blocking, name)
        code, error = attempt(module.output)
        parts = name.split('.') + (['__init__'] if tests.is_package(name) else [])
        file = posixpath.join(*parts) + '.js'
        if error:
            manifest['errors'][name] = error
            code = f'import * as $t from {tr.quote(module.rel("../shim/bridge.js"))};\n$t.untranslated({tr.quote(error)});\n'
        write(out / 'tests' / file, code)
        manifest['modules'][name] = file
    manifest['preload'], manifest['scripts'] = {}, {}
    for name in files:
        manifest['files'][name] = collected(tests.trees[name]) if name in tests.trees else []
        reached = closure(graph, [name, 'conftest'])
        manifest['preload'][name] = [manifest['modules'][step] for step in load_order([pair for pair in late if pair[0] in reached])]
        manifest['scripts'][name] = [[str(tests.paths[used]), manifest['modules'][used]] for used in uses.get(name, []) if used in manifest['modules']]
    write(out / 'manifest.json', json.dumps(manifest, indent=1) + '\n')
    print(f'{len(tests.trees)} test-side modules, {len(manifest["extras"])} extra app modules, {len(manifest["errors"])} untranslatable')
    for module, error in sorted(manifest['errors'].items()):
        print(f'  {module}: {error}', file=sys.stderr)
    for module, error in sorted(manifest['extraErrors'].items()):
        print(f'  {module}: {error}', file=sys.stderr)


if __name__ == '__main__':
    main()
