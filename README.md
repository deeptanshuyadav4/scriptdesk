# Script Desk

An agent site that calls another agent site, on the [open agentic web](https://github.com/cognizant-ai-labs/agentic-web).

![Script Desk: the sample script timed line by line, with the 0:30 target line](docs/screenshot.png)

**Live:** https://scriptdesk.open-agentic-web.workers.dev/ · network URL `https://scriptdesk.open-agentic-web.workers.dev/scriptdesk`

Paste a short video script. The page times every line against your target length. An editor agent says what to cut and, **after you agree on a card**, asks [ClaimCheck](https://deeptanshuyadav4.github.io/claimcheck/), a fact-check site on another origin, to check the riskiest lines. ClaimCheck's agents then run **in your browser, on your own model key**.

Script Desk is ClaimCheck's partner site, built to show the cross-site checks in section 6 of the [open agentic web spec](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md).

## What runs where

| Piece | Where | What it does |
|---|---|---|
| `script_editor` (front agent) | Script Desk's network, your browser | Reads the cue sheet, calls `pace_coach` and ClaimCheck, then adds notes |
| `pace_coach` | Script Desk's network, your browser | Says which lines to cut or shorten to fit the target |
| ClaimCheck (`fact_desk`, `fact_checker`) | ClaimCheck's network, fetched from `deeptanshuyadav4.github.io`, run in your browser | Looks the lines up on Wikipedia and labels them |
| `desk.js` | Script Desk's page | Timing, the lines worth checking, the request, the private-brief guard and the notes check. Plain code, no AI |

## The page checks the agents

- **The request is built by code.** `get_draft_state` returns `claimcheckRequest`: "Fact-check: " followed by the riskiest lines, word for word. The riskiest lines are those with a number, then those with an absolute word such as *every* or *first*. The request uses as many as fit in the 140 characters the consent card shows. The editor copies it.
- **The private brief stays on the page.** Before any consent card, `site.js` asks the page. A request that shares three words in a row, or a number, with the brief, and that the draft doesn't have, is declined before anything is sent, and the Outbox says why.
- **The card shows every time.** "Always allow" is hidden. The page checks each request, so it asks each time.
- **The notes are checked.** `add_desk_notes` refuses:
  - a fact note when ClaimCheck wasn't contacted, with the visitor's OK, in this turn;
  - a label that isn't ClaimCheck's three;
  - a confirmed or estimate note without an English Wikipedia link.

  Notes that pass are shown as "proposed". You add them or don't.
- **The Outbox lists what left.** Every request goes in it, word for word, with your answer. So does every host this page has contacted, from the browser's resource timing. Your key goes only to your AI router, in its request header. ClaimCheck's hidden frame calls Wikipedia from ClaimCheck's own origin.

## Spec section 6, on two origins

| Check | How Script Desk shows it |
|---|---|
| Two-agent network and manifest on an HTTPS host | `scriptdesk.hocon` (2 agents) and `agent-manifest.json`, on Cloudflare (Workers static assets), a different origin from ClaimCheck's GitHub Pages |
| Default router, model and bring-your-own-key | Hosted Otari and `alibaba/qwen3.8-flash` by default; any provider in AI model settings |
| An internal agent and a site action | `pace_coach`; `get_draft_state` (read) and `add_desk_notes` (write, approved by the visitor) |
| Load an exact named network from a second origin after approval | `https://deeptanshuyadav4.github.io/claimcheck/claimcheck`, after the consent card. **Spec checks** shows the exact name compiling and `claimcheck_v2` being refused |
| The second site never gets the key | The runtime sends the key only to the router (`runtime/llm.js`). **Spec checks** shows that ClaimCheck's compiled agents use this page's router, and the Outbox lists every host contacted |
| Private context absent at the peer | The runtime sends ClaimCheck only the request text, with no chat and no `sly_data`. The page also stops a request holding the private brief, and the Outbox shows each request word for word |
| Errors for a bad network, a cycle, a budget and a denied origin | **Spec checks** calls the runtime's own functions (`validateNetwork`, `checkCycle`, `consumeRemoteBudget`, the `allowed_peers` gate) and shows each refusal. No key needed |

**Spec checks** is panel 5 on the page. It calls no model and sends nothing from the draft. Its first two checks fetch ClaimCheck's public files, the same files a real call fetches after you allow it.

## Run it locally

Clone the [agentic-web repo](https://github.com/cognizant-ai-labs/agentic-web) next to this one, then, from the agentic-web folder:

```shell
node skills/agentify-website/scripts/serve_site.mjs ../scriptdesk --port 8091
```

Open http://localhost:8091. Everything above the editor works without a key. To run the editor, choose a provider in **AI model settings** and paste your own key. Keys stay in your browser and go only to that provider. On localhost the runtime also saves the key in a cookie that other local sites can read, so use a key with a low spending limit.

Tests for `desk.js`:

```shell
node --test tests/desk.test.mjs
```

Rebuild after editing `scriptdesk.hocon` or `agent-manifest.json` (from the agentic-web folder):

```shell
node skills/agentify-website/scripts/build_network.mjs ../scriptdesk/scriptdesk.hocon --manifest ../scriptdesk/agent-manifest.json
```

On a Windows checkout with `core.autocrlf`, the build may warn that `partner_rules` differs from the template. The build converts the site's file to LF line endings but reads the template with CRLF. Once both use LF, the text is identical.

## Deploy

The site is static files served by Cloudflare Workers. From the folder above this one, with a config that names `scriptdesk` and sets `assets.directory` to `scriptdesk`:

```shell
npx wrangler deploy -c scriptdesk.wrangler.jsonc
```

Any static host works if it sends `Access-Control-Allow-Origin: *` on the files listed in `_headers`.

## Files

| File | What it is |
|---|---|
| `index.html`, `styles.css` | The page, light and dark: a Swiss grid, Inter Tight and JetBrains Mono, one red for the target line and what the page stops |
| `hero.js` | The hero's sample cue sheet, timed by `desk.js` so its numbers are never typed by hand |
| `fonts/` | Inter Tight and JetBrains Mono, self-hosted (SIL Open Font License) |
| `docs/` | The README screenshot; not deployed |
| `desk.js` | The page's rules: timing, check lines, the ClaimCheck request, the private-brief guard, the notes check |
| `checks.js` | The spec's section 6 checks, run live against the runtime |
| `script.js` | The page object: draft, cue sheet, review step, Outbox |
| `site-actions.js` | `get_draft_state` and `add_desk_notes` |
| `site.js`, `assistant.css` | Boots the runtime, runs the page's guard before each consent card, themes the chat |
| `scriptdesk.hocon` | The agent network source |
| `agent-manifest.json`, `links.json` | Public bundle files; `allowed_peers` lists ClaimCheck's origin |
| `scriptdesk.network.json`, `agent-mcp.json`, `.well-known/`, `bridge/` | Generated by `build_network.mjs`; never edit them by hand |
| `tests/desk.test.mjs` | Tests for `desk.js` |
| `_headers` | CORS for the public agent files on Cloudflare |
| `.assetsignore` | Keeps `.git`, `tests/`, `docs/` and design notes out of the Cloudflare upload |
| `runtime/` | The open agentic web browser runtime, copied unchanged (Apache-2.0) |

## Limits

- ClaimCheck checks only what the request holds: the riskiest lines that fit in 140 characters.
- A call to ClaimCheck runs on your key and costs more than the card's token estimate.
- The runtime won't start an agent more than 90 seconds after your message. Answer the card promptly.
- When the page stops a request, the runtime tells the editor "the user declined". The Outbox shows that it was the page.
- ClaimCheck's labels can vary between runs. Treat them as a starting point.
- The network file, including its instructions, is public.

Licence: Apache-2.0.
