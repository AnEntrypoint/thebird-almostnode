---
name: agent-desktop
description: Operate the graphical programs of this machine with agent-desktop and web pages with agent-browser - read a window or a page as text, click, fill in fields, use menus, start a program, take a screenshot. Use it whenever a task needs a window or a browser rather than a command.
---

Read the program's own guide first: `agent-desktop skills get desktop`. This page adds what is particular to this machine.

## Two places where windows live

| Windows | What works |
|---|---|
| On the page: programs started from the launcher or from a terminal | Reading (`list-windows`, `find`, `snapshot`, `get`) and actions on elements (`click`, `set-value`, `select`, `toggle`). No screenshots, key presses, typing, dragging or window control: for those, open Xfce first. |
| In the Xfce desktop: `open-app xfce`, or the "Xfce" entry of the launcher | All of that, and screenshots. Keys, typing and window control work with `--headed`. |

While Xfce is open, `agent-desktop` works in it, and `agent-desktop launch <program>` opens the program there, unless it already runs on the page: then the open one shows the file.

Xfce needs about half a minute to start. Until then `launch` answers `POLICY_DENIED` ("The window that has the focus could not be read"): send it again.

## Open an app of the launcher

`open-app <id>` opens it for the user and answers once it runs; the first time it may download the app first. `open-app` alone lists every app with its id.

## Working

- This is a slow computer. Reading a window full of menus takes from 10 seconds to a minute. Give `--timeout-ms 60000` to every `find`, `snapshot`, `get` and element action, and `--timeout 60000` to `launch`. Other commands (`press`, `list-windows`, `screenshot`) refuse these options and have a fixed limit; repeat one once after a `TIMEOUT`.
- Prefer `find --app <name> --role <role> --name <text>` to a `snapshot` of a whole program, and send known steps together with `batch`.
- Fill fields with `set-value` and save through the menu. `type --headed` and `press` send real keys, which this computer can drop or repeat; read the field afterwards.
- Run commands in your own shell, never by typing into a terminal window: its text cannot be read back.
- On the page, `--headed` changes nothing. In Xfce, use it for keys, typing and window control, and tell the user before it takes the focus from a window they work in.

## Web pages

`agent-browser` drives a Chromium of its own, without a window; `--headed` on the first command puts that window on the page for the user to watch. Read `agent-browser skills get core` first. Chromium comes from the launcher's Browsers folder or `sudo apt-get install -y chromium`, 180 MB to download. When a command answers that Chrome took more than 30 seconds to start, send it again.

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
