# Architecture decision: remote dashboard through an outbound relay

Status: **proposed; implementation and deployment are not complete**

## Context

The target host runs Node.js 24, starts `index.js` directly, exposes only one allocated port, and does not let the operator change the startup command or set a custom `JS_FILE`. The dashboard therefore cannot depend on opening a second public HTTP port on that host.

The current dashboard is not a standalone static page. Its Express API reads the installation's SQLite database and local files, resolves Discord members, performs OAuth/session checks, and delegates Discord mutations to the bot through the supervisor's child-process IPC. The bot-side `src/dashboard/botBridge.js` is also IPC-only: it activates only when `process.send` exists. It is not a network bridge.

## Decision

Use an outbound reverse-relay rather than exposing a new port on the game/bot host:

1. **Cloudflare Pages/Workers** serves the dashboard's browser assets and provides the public HTTPS origin.
2. A **Cloudflare Worker gateway** accepts browser requests and places bounded, short-lived request envelopes in a per-installation mailbox.
3. A **bot-host relay agent** makes outbound HTTPS long-poll requests to the Worker. It forwards each accepted request to the existing Express dashboard bound to loopback, then posts the response back to the mailbox.
4. The browser receives the response from the same public origin. Existing Express routes remain the authority for database access, permission checks, CSRF checks, OAuth, and audit records.
5. Discord actions continue through the existing supervisor → child-process IPC → bot bridge path. The remote relay must never call Discord actions directly.

This avoids requiring a second inbound port and avoids duplicating the dashboard's permission model in a new API implementation.

## Required process refactor

The host currently starts `index.js`, while `dashboard.js` is the supervisor parent and the supervisor forks `index.js` as the bot child. Simply importing `dashboard.js` from `index.js` would recursively fork another copy of the bot.

Before enabling the relay, split the bot runtime into a dedicated child entry point (for example `src/bot-entry.js`) and make the host entry point start the supervisor/dashboard parent. Update the supervisor to fork only the dedicated child entry point. Preserve a documented bot-only command for local development.

## Relay security requirements

- Use HTTPS only and a per-installation high-entropy relay credential stored as a host environment secret; never put it in the browser bundle, repository, URL, or logs.
- Authenticate every agent poll and response with a keyed MAC over the method, installation ID, request ID, timestamp, and body digest.
- Enforce a short timestamp window, unique request IDs, one-time completion, and server-side expiry to prevent replay.
- Bind each mailbox to one installation; never allow a browser-supplied installation ID to select another installation.
- Limit request/response body sizes, allowed HTTP methods, paths, headers, concurrency, and maximum execution time.
- Strip hop-by-hop headers and all relay credentials before forwarding to Express or returning to the browser.
- Do not expose `.env`, bot tokens, OAuth client secrets, relay credentials, or raw process environment to the browser. Preserve the existing owner-only restrictions and additionally redact secrets from any configuration response.
- Keep the local Express listener on loopback. Do not enable insecure public binding and do not disable OAuth, session validation, permissions, or CSRF.
- Treat timeout as an unknown outcome for mutations; use idempotency keys where possible and never automatically replay a mutation after an ambiguous timeout.
- Add audit events for relay authentication failures, rejected paths, expired requests, and duplicate completions without logging credentials or private message content.

## Compatibility and behavior

- OAuth callback URLs and cookie scope must use the stable Cloudflare HTTPS origin.
- The relay must support normal API request/response bodies and redirects. Long-running ticket actions need a bounded wait compatible with the existing 90-second supervisor command timeout.
- Live console streaming and other long-lived connections are not assumed to work through the first relay version. They must use bounded polling or be explicitly marked unsupported until separately implemented.
- The dashboard's existing static assets must be identified and deployed as Worker/Pages assets; do not copy an unreviewed build or assume the Express server's filesystem paths exist in Cloudflare.

## Delivery stages

1. Refactor process entry points and add regression tests proving that the bot starts exactly once in both hosted and local modes.
2. Implement and test the relay mailbox Worker, schema/migrations, authentication, expiry, replay protection, limits, and request/response lifecycle.
3. Implement the host-side relay agent and local Express forwarding, including clean shutdown and reconnect behavior.
4. Adapt the dashboard asset/API origin and OAuth redirect handling; redact secrets in browser-facing configuration routes.
5. Add integration tests for OAuth, CSRF, permissions, ticket actions, timeout behavior, host disconnects, and duplicate/replayed requests.
6. Document Cloudflare provisioning and host environment variables. Deploy only after the Worker, storage binding, and secrets are configured.

## Explicit non-goals for the first release

- No public port on the bot host.
- No direct browser-to-bot connection.
- No new database replacing the bot's existing SQLite database.
- No weakening of authentication or permission checks.
- No claim of production readiness until the integration tests and a real host/Cloudflare smoke test pass.

## Current limitation

This decision record does not implement or deploy the relay. It records the safe architecture and the dependencies that must be completed before the remote dashboard can be enabled. The existing local dashboard remains the source of truth until those stages are complete.
