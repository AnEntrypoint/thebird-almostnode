---
name: desktop
description: See and use the graphical programs of this machine - look at the Linux windows, click, type, press keys, scroll, open a program, or hand a whole job in the windows to a planner; also drive web pages with agent-browser. Use it whenever a task needs a window or a browser rather than a command.
---

The windows are used through [freefall](https://github.com/walidboulanouar/freefall). A picture shows all Linux windows of this page and nothing else: no terminal, no Freddie, no craft app. The person keeps their own pointer and keyboard while you work.

## The tool

In gm and Freddie it is the tool `desktop`. From any other program, use `gm desktop`:

```sh
gm desktop observe                        # a picture of the windows, saved as a file; its path is printed
gm desktop act 'open "Mousepad"'
gm desktop act 'click 412 230' 'wait 1500'
gm desktop act 'type "Hello world"' 'press ctrl+s'
gm desktop run_task 'Write a shopping list in Mousepad and save it as /workspace/list.txt'
gm desktop task_status <id>               # waits for the task and says how it ended
gm desktop stop
```

`act` runs your own steps, `run_task` lets freefall's planner look, decide and act until the job is done. The planner and `observe` need a model that can read pictures; `GM_DESKTOP_MODEL` names one for the planner. The first call takes about 20 seconds, because the service starts then.

## The steps `act` takes, one for each argument

| Step | What it does |
|---|---|
| `click X Y`, `click X Y right`, `click X Y x2`, `move X Y` | the pointer, in pixels of the last picture |
| `drag X1 Y1 X2 Y2` | press, move and let go: selects text, moves a file onto a folder, moves or resizes a window |
| `scroll X Y DX DY` | positive `DY` scrolls down; 120 is one notch of a wheel |
| `type "text"` | types into the window you last clicked or opened; `\n` is Enter |
| `press ctrl+shift+s` | a key or a combination |
| `hold shift`, `release shift` | keeps a key down between steps |
| `wait 500` | milliseconds |
| `open "Name"` | brings an open window to the front, or opens an app of the launcher, a program of the machine, a folder or a file |

## Working

- Look first, act, then look again: a window can take a few seconds to redraw on this computer.
- Prefer a command to a window when both do the job. Run commands in your own shell, never in a terminal window.
- A `click` of `act` on a button, menu, tab or text field that the program names runs at once, unless the name says that it sends, deletes, pays or throws work away (Don't Save, Discard). Freefall asks the person on the page before every `drag` and `release mouse` of `act`, and before a `click` where it knows no control: a window's title bar, blank space, a terminal, the files in Thunar's icon view. There, use `open`, keys and shortcuts, or `run_task`, whose clicks are judged by the words of the task.
- It also asks before a step that sends, deletes, pays or throws work away, before keys that quit or close, before most uses of Enter, and before you type words when it does not know yet which field has the keyboard. It judges all steps of one `act` before it runs them. So end the `act` that clicks a field or opens a program with `wait 1500`, and type in the next one. No answer counts as no. Tell them that a question waits, and do not look for a way around it.
- They can stop you with Esc pressed twice, or with Stop in the top bar.
- `open-app <id>` in a shell opens any app of the page's launcher, also those without a Linux window; `open-app` alone lists them.
- For programs that need a whole desktop, `open "Xfce"` gives one in a window.

## Web pages

`agent-browser` drives a Chromium of its own, without a window; `--headed` on the first command puts that window on the page for the person to watch. Read `agent-browser skills get core` first. Chromium comes from the launcher's Browsers folder or `sudo apt-get install -y chromium`, 180 MB to download. When a command answers that Chrome took more than 30 seconds to start, send it again.
