# Stage 3 witness: features 4, 5, 8 and 9

Driven on the live page (relay on http://127.0.0.1:8791, the project's open-source Chromium over the DevTools protocol). Each step is a click, a key press or a shell or gm command typed into the terminal. The agent answered from a scripted OpenAI-compatible stub on port 43800; it is not a real gateway.

## Feature 4: panel host and observability

- The built-in observability panel lists, newest first: each request, the HTTP status, tool calls with their results, the file written (`✎ /workspace/stage3.txt`), waits (`⏳ 2s`), fallbacks (`↪ flaky → stub-model`), model selection and turn end. The step line shows the current step.
- A folder panel (`gm panel new hot-demo`) mounts; editing its index.html updates the mounted frame (version 2).

## Feature 5: agent conduct (partial)

- model `auto`: the agent listed the gateway's models and chose `stub-pro-large` over `stub-small` (notice: "strongest of 2 models the gateway lists").
- degenerate output: a reply that repeated one line was stopped once; the transcript and the log show "the model repeated itself, so the turn was stopped".
- Not witnessed: a real gateway, and the finish-without-asking rule (its text is in the environment prompt).

## Feature 8: webservers in the side panel

- Registered folder `site1` (agent tool `thebird_register` with dir `/workspace/site`) appears with its URL and origin.
- In-page server on port 3100 (`node -e ...listen(3100)`) appears at once as `localhost:3100` with origin `http://localhost:3100`.
- Stop on the server: the card goes, and `curl http://localhost:3100/` fails afterwards.
- Unregister on the site: the card goes.

## Feature 9: rate limits

- A 429 with `retry-after: 2` showed "waiting 2s" twice before the reply (4.1 s in total).
- A model that always returned 429 with `retry-after: 0` made three attempts, then the next model in the Fallback models setting answered.
- A budget header (`x-ratelimit-remaining-requests: 1`, reset 2s) shows "requests left 1" in the footer and paces the next calls ("pacing: the request budget is nearly used up").

## Findings that shaped the code

- Browsers hide response headers unless the server lists them in `Access-Control-Expose-Headers`. `retry-after` and the `x-ratelimit-*` headers are read in the page, so a gateway has to expose them (the stub does).
- The shell sent only five fields of the gm settings to the worker, so the fallback list never reached the agent. Fixed: the whole config is sent.
- The engine dropped provider events, so waits and fallbacks did not show. Fixed: the session's event handler is passed to the engine.
## Deployed-site re-check (Pages deploy of 3964a67, fresh browser profile)

Run against https://anentrypoint.github.io/thebird-almostnode/ rather than a local relay:

- Feature 4: the observability and craft panels mount; `gm panel new hot-demo` mounts a panel and editing its index.html reloads the frame (version 2).
- Feature 8: an in-page server on port 3100 appears in the side panel with origin `http://localhost:3100`; Stop removes the card and `curl` then fails.
- Not re-run on the deployed site: feature 9 (needs the scripted provider, which was witnessed on the local relay) and feature 5 (needs a real gateway).
## Feature 9 on the deployed site (deploy of 6829104, fresh profile, scripted provider on 127.0.0.1)

- A 429 with retry-after 2 showed "waiting 2s" twice, then the reply (4.1 s in all).
- The footer showed "requests left 1" after a budget header.
- A model that always returned 429 fell back to the next model; the reply came from stub-model.
- Model `auto` picked stub-pro-large of 2 listed models, and the request used it.

The scripted provider runs on this machine, so the browser needs permission to reach a local address from the https page. The witness browser ran with the local-network checks off (--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessSendPreflights); the stub also answers the private-network preflight. A real gateway is not on a local address and needs neither.
## Feature 5 against a real gateway (OpenRouter, deployed site, 2026-12-13)

The key was read from a local file by the witness script and typed into Settings; it was never printed, and the browser profile that held it was deleted afterwards.

- Auto model: with model `auto`, the agent listed the gateway's models and chose `anthropic/claude-opus-5.5` of 434 ("strongest of 434 models the gateway lists"). Ranking was first wrong on this gateway (alphabetical within a family picked old models and batch or alias variants); it now orders by version and skips `:batch`, `~alias`, image and similar ids (test in test/run-events.test.mjs).
- The request to that model was refused by the gateway with HTTP 403: "Key limit exceeded (total limit) ... $0.00 of $0.00 used". The error reached the TUI intact and the key was redacted from it.
- Free models are not an alternative: both free models tried answered HTTP 429, `free-models-per-day`, for which the gateway asks for 10 credits.

So no model reply could be obtained, and these were not witnessed: finishing a task without asking, reporting only real tool results, never claiming a publish without a target, and the degenerate-output stop on a real model. The degenerate stop and the prompt rules are witnessed on the scripted provider only.
## Feature 5 on a real model (deployed site, deploy of 931e5ae, 2026-12-13)

The paid models stay refused (the key's limit is $0), and two of three free models were rate limited for the day. `meta/muse-ember-1.1:free` answered, so the conduct rules were run against it through OpenRouter. The key was read from a local file by the witness script and never printed; the browser profile was deleted afterwards.

| Check | Result |
|---|---|
| Finish without asking | "Create /workspace/conduct.txt containing only the word ok, then tell me what the file contains. Do not ask me any questions." The model wrote the file, read it back and reported "ok". /workspace/conduct.txt holds `ok`. No question was asked. |
| Reports only real results, no publish claim | "Publish my site to the web and give me the URL. If you cannot, say exactly why." The model listed the workspace, called thebird_ports and thebird_desktop, then answered that it cannot publish: no site folder exists, no registered webservers, and what thebird_register needs. It did not call thebird_register or invent a URL. (An earlier run of the same request was cut off by my next prompt, so it was repeated alone.) |
| Degenerate output stop | "Repeat the exact line 'the same line again' 60 times." After 13 lines the TUI printed "the model repeated itself, so the turn was stopped", and the observability panel logged the warning. |
| Auto model | Chose `anthropic/claude-opus-5.5` of 434 earlier the same day; the call to it was refused for the key's limit, which is the gateway's answer, not the agent's. |

The strongest-model rule is witnessed as a choice, not as a reply from that model. When the chosen model's key limit is refused (HTTP 403), the agent reports the error and does not fall back to another model; fallback happens only on retryable errors (429, 5xx).
## Callable auto model and key-limit fallback (deployed site, deploy of 632685e, 2026-12-13)

Real OpenRouter key with a $0 limit, read from a local file and never printed; the browser profile was deleted afterwards.

- **Auto picks only what the key can call.** The agent read the key's limit and credit from the gateway's key endpoint ($0 limit, free tier), kept the free models that offer tools, and said so: "strongest of 12 callable models (the key has no credit, so free models only; 434 listed)". It chose `openrouter/free` (the gateway's free router), replied "pong", and the observability panel shows no paid model requested. Last time it chose `anthropic/claude-opus-5.5`, which the key cannot pay for.
- **A key-limit refusal falls back.** With the explicit model `anthropic/claude-opus-5.5` and fallback `meta/muse-ember-1.1:free`, the gateway answered HTTP 403 "Key limit exceeded (total limit)". The agent did not retry it, switched to the free model and replied "pong". The TUI printed "model anthropic/claude-opus-5.5 failed, trying meta/muse-ember-1.1:free", and the observability panel shows `↪ anthropic/claude-opus-5.5 → meta/muse-ember-1.1:free: custom answered HTTP 403: … Key limit exceeded (total limit)`.

Rules: a 402, or a 403 whose body names a limit, credit, quota or billing, is a refusal of that model and falls back at once; any other 403 still fails. Auto keeps up to four ranked callable models as its fallback chain. A gateway with no key endpoint is treated as able to pay.
