---
name: agent-desktop
description: Operate the graphical programs of this machine with agent-desktop - read a window as text, click, fill in fields, use menus, start a program, take a screenshot. Use it whenever a task needs a window rather than a command.
---

Read the program's own guide first: `agent-desktop skills get desktop`. This page adds what is particular to this machine.

## Two places where windows live

| Windows | What works |
|---|---|
| On the page: programs started from the launcher or from a terminal | Reading (`list-windows`, `find`, `snapshot`, `get`) and actions on elements (`click`, `set-value`, `select`, `toggle`). No screenshots, key presses, dragging or window control. |
| In the Xfce desktop: the "Xfce" entry of the launcher | All of that, and screenshots, keys and window control. |

While Xfce is open, `agent-desktop launch <program>` opens the program there, unless it already runs on the page: then the open one shows the file.

## Working

- This is a slow computer. Reading a window full of menus takes from 10 seconds to a minute. Give `--timeout-ms 60000` to every `find`, `snapshot`, `get` and element action, and `--timeout 60000` to `launch`. Other commands have a fixed limit; repeat one once after a `TIMEOUT`.
- Prefer `find --app <name> --role <role> --name <text>` to a `snapshot` of a whole program, and send known steps together with `batch`.
- Fill fields with `set-value` and save through the menu. `type --headed` and `press` send real keys, which this computer can drop or repeat; read the field afterwards.
- Run commands in your own shell, never by typing into a terminal window: its text cannot be read back.
- Web pages belong to `agent-browser`, not to this program.
- Use `--headed` only when the user wants to see the pointer or the focus move, or when nothing else works.

## Example

```sh
agent-desktop launch mousepad --arg /workspace/note.txt --timeout 60000
agent-desktop find --app mousepad --role textfield --timeout-ms 60000      # answers a ref such as @s1abc:e1
agent-desktop set-value @s1abc:e1 'Hello' --timeout-ms 60000
agent-desktop find --app mousepad --role menu --name File --timeout-ms 60000
agent-desktop click @s2def:e1 --timeout-ms 60000
agent-desktop find --app mousepad --role menuitem --name Save --timeout-ms 60000
agent-desktop click @s3ghi:e1 --timeout-ms 60000
```
