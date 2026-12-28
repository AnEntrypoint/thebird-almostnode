# Freefall

Agents in the page can see and operate the programs of your computer through [Freefall](https://github.com/walidboulanouar/freefall). A web page cannot connect to Freefall itself, so the page has to be served by the local host:

```bash
node bin/thebird-web-host.js start --desktop
```

Open the address it prints. Then:

- the gm agent has a `desktop` tool and sees the pictures;
- the shell has a `desktop` command for you, opencode and Freddie (`desktop` alone lists it). `observe` and `act` save the picture to `/workspace/.gm/desktop.jpg`, which opencode can read;
- Freddie has the `desktop` tool too, but is not shown the pictures: it uses `run_task`, where Freefall's own model looks and acts.

Freefall must be installed or its app open. Freefall itself asks you before it sends, deletes or pays. Its planning model and keys come from the host's environment (`GM_API_KEY`, `GM_DESKTOP_MODEL`), not from the page's settings.

Without `--desktop`, and on the public site, there is no desktop tool. With it, the host answers only its own page on this computer (loopback address, same origin, JSON requests). Everything served from that origin counts as the page, including a local server you open through `__thebird/port/<n>/`.
