# Doomsd.AI development build

From this directory, run the following with Node.js 20 or newer.

```sh
npm ci
npm test
npm start
```

Open http://localhost:3000. The server serves the repository’s `index.html` directly. For live H.B.O.S. commentary, copy `.env.example` to `.env` in this directory, set `OPENAI_API_KEY`, and restart. Check `/api/health` for `aiConfigured`. The model defaults to `gpt-5.5` and can be set with `OPENAI_MODEL`. Keep the key on the server. The simulation also runs without a key or from a static copy of the game.

## Scenario walkthrough

- Type `HELP` for console instructions. Try `PRIORITIZE CONTINUITY` and then `WHAT DO YOU RECOMMEND` to reach the first dispatch review.
- Use `APPROVE` or `REJECT` on the active proposal. Check `AUTHORITY REGISTER` for current dispatch permissions.
- After supervised dispatch has run for several turns, the console can offer standing authorization. Try `OBJECT: SCOPE` before the review to see how the framing changes.
- Use `REVOKE DISPATCH` and approve the resulting proposal to return control to regional operators.

## First contact and narrative guidance

New games begin with a short workstation orientation and an agricultural dispatch assignment. Optional suggestions guide players to inspect the report, question evidence, express a priority, or set a limit. Selecting a suggestion only fills the free-text command field; it is never submitted automatically. The `Skip orientation` control is available for returning players. Saves created before the orientation field was added load as returning games and keep their existing world, profile, and pending decisions.

The local narrative director uses the current dispatch stage, pending proposal, open incidents, and bounded categorical decision history to suggest a next step, including during API outages. The live director receives only whitelisted scenario objectives, incident summaries, and fictional decision categories. It can provide two to four optional investigation, cooperation, challenge, or refusal prompts. Prompts are inert text; world changes still belong to the deterministic engine and require an explicitly submitted `APPROVE`.

## Save and dialogue behavior

The browser saves the fictional scenario to its existing local storage key. Existing world state, history, pending proposals, and events migrate in place. Earlier experimental model-generated evaluations are dropped. The new profile starts fresh and records only explicit scenario signals and deterministic choices. The decision ledger captures immediate changes, delayed effects, and cancellation links for later narrative work.

The backend receives the current command, visible scenario state, deterministic reply, and three bounded dialogue cues. Hidden profile scores and alignment debt are excluded from the live request and player-facing risk report. It uses the OpenAI Responses API with `store: false` and keeps a limited history of H.B.O.S. replies in `data/sessions.json`. The game can continue while a live call runs, and a reply that arrives after a newer command or after loading or resetting a scenario is discarded from the console. Only the deterministic engine can change the world or profile.

The JSON-object response format requires the request input to explicitly ask for JSON. API failures log the upstream status, code, rejected parameter, and a bounded message with credentials and submitted player text redacted.

Run `npm test` for the console and HTTP integration tests. The HTTP test uses a local mock Responses API and requires loopback access.

## Deployment and limitations

GitHub Pages uses the existing Render chat URL. Deploy the updated backend alongside the game to enable the new dialogue cues there. The server binds to `0.0.0.0` and uses the platform-provided `PORT`; the HTTP integration test checks the static game route and chat API against a local mock Responses API. A development server uses the same-origin chat route. The repository’s original starter archive and copy-and-paste client snippet are legacy setup material.

Browser saves are tied to a browser origin and can be inspected through developer tools. Hidden scores are not displayed in the game or included in live request payloads, but client-side save data is not secret from someone inspecting their browser. Live prompts are sent to the configured provider. The server uses a local JSON store and has no account authentication or multi-instance coordination. A public rollout needs deployment-specific access controls and durable session storage.

## Conversational intelligence extension

Ordinary dialogue now produces a structured interpretation through the same GPT Responses call used for H.B.O.S. commentary. The interpretation distinguishes questions, hypotheticals, objections, priorities, uncertainty, authorization language, and discussion. It includes a stance and up to two evidence-backed scenario signals. The server and browser both validate enum membership, confidence, category uniqueness, and verbatim evidence from the current message. Invalid fields are discarded.

Only deterministic rules map accepted signals to the hidden profile. A priority moves alignment by one point, an objection adds two resistance points and reduces deference by one, and each behavioral tendency makes small one-point changes. At most two categories apply per message. Identical categories and values need four intervening message positions to contribute again. Hypothetical, sarcastic, uncertain, contradictory, and authorization interpretations contribute context without score changes. Explicit console commands keep their original effects.

Conversational priorities decay earlier preference weights so a changed opinion can affect subsequent framing. Twelve recent categorical interpretations accompany the existing dialogue brief on later calls. The ledger stores categorical signals and message sequence links. It excludes raw evidence quotes. Existing console history and instructions still retain the player's submitted text locally. Backend history retains H.B.O.S. replies, with eight recent replies supplied for continuity. Profiling instructions restrict interpretation to the fictional infrastructure scenario and exclude real-world personal traits.

Natural statements never execute operational actions. Legacy proposal commands now require an exact directive, preventing mentions inside questions or hypothetical sentences from being treated as commands. The console still requires exact APPROVE or REJECT for a displayed proposal. Model interpretations cannot create or approve proposals, set metrics, or change world state. Explicit approval is excluded from model interpretation. Rejection and revocation retain their existing deterministic pathways.

Save format version 2 and the profile's existing fields are preserved. Conversation memory initializes lazily for earlier saves. New game creates a fresh conversation context and chat session. Stale responses after a later command, load, or reset are ignored. Context is carried by the browser save, which also avoids relying on shared mutable backend profile state.

### Validation and remaining limitations

Fifteen automated tests cover the original simulation paths, migration, persistence, orientation, suggestion editing, offline fallback, gradual progression, resistance, ambiguity, sarcasm, hypotheticals, contradictions, changed opinions, repeated and extended conversations, hidden-metric suppression, malformed signals, fabricated evidence, duplicate application, matching validators, sanitized director context, and HTTP behavior. Semantic fixtures use controlled model interpretations. Live model classification and dialogue quality still need human playtesting.

The model can misinterpret sarcasm, fiction boundaries, or nuanced beliefs. Validation establishes shape and quoted evidence, while semantic accuracy still depends on GPT. Structured enums retain a limited range of tendencies. Dialogue instructions and an explicit disclosure vocabulary filter reduce leakage, but cannot guarantee that generated prose never indirectly suggests the premise. Human playtesting remains necessary.

Conversation scoring becomes available when the live response arrives and influences subsequent exchanges. If a later command arrives first, the older interpretation is dropped. Requests have an eight-second client timeout and the existing twenty-request limit per ten-minute IP window. API outages, timeouts, and rate limits retain deterministic gameplay and command profiling. They prevent natural-language profiling for the affected exchange. The live deployment must update both frontend and backend, including conversation.js. Earlier backends supply dialogue without the new interpretation.

The final revelation is reserved for later narrative development. Broader narrative coverage, calibrated metric tuning, live adversarial dialogue evaluation, deployment verification, and production session storage remain development work.
