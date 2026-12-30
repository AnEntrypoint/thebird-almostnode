import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { freshShell } from './support/shell-engine.mjs';

const lines = (...all) => `${all.join('\n')}\n`;
const recipe = (text) => `\t${text}`;

const CASES = {
  'variables and functions': {
    files: {
      Makefile: lines(
        'SRC := src/a.c src/b.c lib/c.c',
        'OBJ = $(patsubst %.c,%.o,$(SRC))',
        'OBJ2 = $(SRC:.c=.o)',
        'LATE = $(WHEN)',
        'EARLY := $(WHEN)',
        'WHEN = later',
        'ADD = one',
        'ADD += two',
        'KEEP ?= kept',
        'KEEP ?= not',
        'define BLOCK',
        'first line',
        'second $(ADD)',
        'endef',
        'greet = hello $(1), $(2)',
        'EMPTY :=',
        'COMMA := ,',
        'HASH := a\\#b # trailing comment',
        'all:',
        recipe('@echo $(OBJ)'),
        recipe('@echo $(OBJ2)'),
        recipe('@echo "[$(LATE)][$(EARLY)][$(ADD)][$(KEEP)]"'),
        recipe('@echo $(dir $(SRC)) / $(notdir $(SRC)) / $(suffix $(SRC)) / $(basename $(SRC))'),
        recipe('@echo $(addprefix -I,inc x) $(addsuffix .h,a b) $(join a b c,1 2)'),
        recipe('@echo $(word 2,$(SRC)) $(words $(SRC)) $(wordlist 2,3,$(SRC)) $(firstword $(SRC)) $(lastword $(SRC))'),
        recipe('@echo $(filter src/%,$(SRC)) / $(filter-out src/%,$(SRC)) / $(sort b a b c)'),
        recipe('@echo "$(subst .,_,a.b.c)" "$(strip   x    y  )" "$(findstring ll,hello)" "$(findstring zz,hello)"'),
        recipe('@echo $(foreach n,1 2 3,n$(n)) $(if $(EMPTY),yes,no) $(or $(EMPTY),alt) $(and a,b)'),
        recipe('@echo "$(call greet,you,again)"'),
        recipe('@echo $(origin ADD) $(origin CC) $(origin NOPE) $(origin @) $(flavor ADD) $(flavor EARLY)'),
        recipe('@echo "$(HASH)" "$(COMMA)"'),
        recipe('@echo $(shell echo from shell; echo second)'),
        recipe('@echo "$${HOME:+set}" $$((2 + 3))'),
        recipe("@echo '$(value LATE)'"),
      ),
    },
  },
  'prerequisites, automatic variables and up to date checks': {
    files: {
      Makefile: lines(
        'all: out/app.txt',
        'out/app.txt: one.txt two.txt one.txt | out',
        recipe('@echo "at=$@ first=$< all=$^ plus=$+ new=$? order=$| dir=$(@D) file=$(@F)"'),
        recipe('cat $^ > $@'),
        'out:',
        recipe('mkdir -p $@'),
      ),
      'one.txt': '1\n',
      'two.txt': '2\n',
    },
    runs: [[], [], ['all'], ['out/app.txt'], ['one.txt'], ['-B'], ['-q'], ['-n', '-B'], ['-s', '-B']],
  },
  'pattern rules, chaining, static patterns and suffix rules': {
    files: {
      Makefile: lines(
        'NAMES = a b',
        'all: $(NAMES:=.upper) c.copy d.sorted',
        '.PHONY: all',
        '.SECONDARY:',
        '%.upper: %.mid',
        recipe('tr a-z A-Z < $< > $@'),
        '%.mid: %.txt',
        recipe('@echo stem=$*'),
        recipe('cp $< $@'),
        'c.copy d.copy: %.copy: %.txt',
        recipe('@echo static $* $<'),
        recipe('@cp $< $@'),
        '.SUFFIXES: .sorted .txt',
        '.txt.sorted:',
        recipe('sort $< > $@'),
      ),
      'a.txt': 'aa\n',
      'b.txt': 'bb\n',
      'c.txt': 'cc\n',
      'd.txt': 'z\ny\n',
    },
    runs: [['all'], ['all'], ['a.upper']],
  },
  'phony targets, command line variables, conditionals and prefixes': {
    files: {
      Makefile: lines(
        'MODE ?= debug',
        'ifeq ($(MODE),debug)',
        'FLAGS = -g',
        'else ifeq "$(MODE)" "release"',
        'FLAGS = -O2',
        'else',
        'FLAGS = none',
        'endif',
        'ifdef EXTRA',
        'FLAGS += $(EXTRA)',
        'endif',
        'ifndef EXTRA',
        'FLAGS += -no-extra',
        'endif',
        '.PHONY: show clean fail tolerant',
        'show:',
        recipe('echo $(FLAGS)'),
        recipe('@echo quiet'),
        recipe('-false'),
        recipe('@echo after'),
        'clean:',
        recipe('rm -f nothing'),
        'fail: show',
        recipe('@exit 3'),
        recipe('@echo never'),
        'tolerant:',
        recipe('@cd /; pwd'),
        recipe('@pwd | grep -c /'),
      ),
      show: 'a file with the same name as a phony target\n',
    },
    runs: [[], ['MODE=release', 'EXTRA=-v'], ['MODE=x', 'show', 'clean'], ['fail'], ['-i', 'fail'], ['-n', 'fail'], ['missing'], ['-k', 'fail', 'missing', 'clean'], ['tolerant']],
  },
  'recursive make, include, eval, export and target variables': {
    files: {
      Makefile: lines(
        'include common.mk',
        '-include absent.mk',
        'export GREETING = hi',
        'PLAIN = hidden',
        'PRODUCTS = x y',
        'define template',
        '$(1).out:',
        '\t@echo building $$@ with $$(FLAG_$(1)) > $$@',
        'ALL += $(1).out',
        'endef',
        'FLAG_x = -x',
        'FLAG_y = -y',
        '$(foreach p,$(PRODUCTS),$(eval $(call template,$(p))))',
        'all: $(ALL) env sub',
        recipe('@cat $(ALL)'),
        'env:',
        recipe('@echo "$$GREETING [$$PLAIN] $(COMMON)"'),
        'sub:',
        recipe('@$(MAKE) --no-print-directory -C inner say WORD=deep'),
        'special: VALUE = changed',
        'special: dep',
        recipe('@echo special $(VALUE)'),
        'dep:',
        recipe('@echo dep $(VALUE)'),
        'VALUE = base',
        '%.log: VALUE += pattern',
        'z.log:',
        recipe('@echo $(VALUE)'),
      ),
      'common.mk': 'COMMON = common\n',
      'inner/Makefile': lines('say:', recipe('@echo "$(WORD) $$GREETING level $(MAKELEVEL)"')),
    },
    runs: [['all'], ['special'], ['dep'], ['z.log'], ['sub', 'WORD=top']],
  },
  'an ordinary project makefile with help, loops, wildcards and clean': {
    files: {
      Makefile: lines(
        '.DEFAULT_GOAL := help',
        'CC = echo cc',
        'CFLAGS ?= -Wall',
        'SRCS := $(sort $(wildcard *.c src/*.c))',
        'OBJS := $(SRCS:.c=.o)',
        'TARGET = app',
        '.PHONY: help all clean loop',
        'all: $(TARGET) ## build the program',
        '$(TARGET): $(OBJS)',
        recipe('$(CC) $(CFLAGS) -o $@ $^'),
        recipe('@touch $@'),
        '%.o: %.c common.h',
        recipe('$(CC) $(CFLAGS) -c $< -o $@'),
        recipe('@touch $@'),
        'clean: ## remove what was built',
        recipe('$(RM) $(OBJS) $(TARGET)'),
        'help: ## show this help',
        recipe("@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = \":.*?## \"}; {printf \"%-8s %s\\n\", $$1, $$2}'"),
        'loop:',
        recipe('@for f in $(SRCS); do \\'),
        recipe('\techo "file $$f"; \\'),
        recipe('done'),
        recipe('echo one \\'),
        recipe('two'),
      ),
      'a.c': '',
      'src/b.c': '',
      'common.h': '',
    },
    runs: [[], ['all'], ['all'], ['loop'], ['clean'], ['-n', 'all'], ['all', 'CFLAGS=-O2 -g'], ['--no-print-directory', '-s', 'clean']],
  },
  'one shell recipes and silent targets': {
    files: {
      Makefile: lines('.ONESHELL:', '.SILENT: hush', 'all: hush', recipe('@x=1'), recipe('echo x is $$x'), 'hush:', recipe('echo hushed')),
    },
  },
  'errors are reported like make does': {
    files: {
      Makefile: lines('all: gone', recipe('@echo no')),
      'spaces.mk': 'all:\n        echo x\n',
      'loop.mk': 'A = $(A)\nall:\n\t@echo $(A)\n',
      'err.mk': '$(error stop here)\n',
      'note.mk': '$(info note)\n$(warning careful)\nall: ;@echo inline\n',
      'cycle.mk': 'a: b\n\t@echo a\nb: a\n\t@echo b\n',
    },
    runs: [[], ['-f', 'spaces.mk'], ['-f', 'loop.mk'], ['-f', 'err.mk'], ['-f', 'note.mk'], ['-f', 'cycle.mk'], ['-f', 'absent.mk'], ['nothing']],
  },
};

const withoutShellNoise = (text) => text.replace(/^.*(mkdir|rm): .*$/gm, '');

for (const [title, { files, runs = [[]] }] of Object.entries(CASES)) {
  test(`make matches GNU make: ${title}`, async () => {
    const host = mkdtempSync(join(tmpdir(), 'make-'));
    const sh = await freshShell(`make-${title.replace(/\W+/g, '-')}`);
    const early = new Date(Date.now() - 60000);
    for (const [name, content] of Object.entries(files)) {
      mkdirSync(dirname(join(host, name)), { recursive: true });
      writeFileSync(join(host, name), content);
      utimesSync(join(host, name), early, early);
      sh.put(name, content);
    }
    for (const args of runs) {
      const real = spawnSync('make', args, { cwd: host, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: '/workspace', LANG: 'C' } });
      const quoted = args.map((arg) => `'${arg}'`).join(' ');
      await sh.run(`make ${quoted} > .out 2> .err; echo $? > .status`);
      const mine = { status: Number(sh.read('.status')), stdout: sh.read('.out'), stderr: sh.read('.err') };
      const label = `make ${args.join(' ')}`;
      assert.equal(mine.stdout, real.stdout, `${label}\n${mine.stderr}`);
      assert.equal(withoutShellNoise(mine.stderr), withoutShellNoise(real.stderr), label);
      assert.equal(mine.status, real.status, label);
    }
    rmSync(host, { recursive: true, force: true });
  });
}
