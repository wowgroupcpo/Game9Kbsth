# GAME9K Game SDK v1.0 (reference)

Thin browser client for approved HTML5 games hosted inside the GAME9K isolated player iframe.

## Capabilities and safety
- Receives a launch bootstrap from the trusted player shell via `postMessage`.
- Exchanges the single-use launch ticket exactly once at `POST /game-sessions/{sessionId}/exchange`.
- Keeps the returned session-event credential in memory only; never persists it or puts it in a URL.
- Sends `game_started`, `learning_objective_completed`, and `game_completed` events with unique IDs and monotonic sequence numbers.
- Restricts both exchange and event requests to the exact API origin configured in `trustedApiOrigins`.
- Uses the session-event credential, never the launch ticket, for gameplay event requests.
- Queues an event only after network failures or temporary HTTP responses (408, 429, 5xx). Deterministic 4xx/409 responses are not queued.
- If the ticket exchange has an ambiguous network outcome, the SDK discards the bootstrap and requires a fresh player-shell launch. It never replays the single-use ticket.
- Does not grant XP, levels, badges, wallet balances, or tokens. The backend validates evidence and decides outcomes.

## Integration
Configure exact player-shell and API origins. Wildcards, URL credentials, query strings, and fragments are rejected. API base URLs may include a path prefix.

```ts
import { Game9KSDK } from "@game9k/game-sdk";

const game9k = new Game9KSDK({
  trustedHostOrigins: ["https://player.example.com"],
  trustedApiOrigins: ["https://api.example.com"],
  onReady: () => console.info("GAME9K session ready"),
  onError: (error) => console.error(error),
});
game9k.start();

// Call only after the corresponding game action really occurs.
await game9k.gameStarted();
await game9k.learningObjectiveCompleted({ objective_key: "math.fractions.level_01", score: 0.92 });
await game9k.gameCompleted({ result_code: "completed", score: 0.92 });
```

On event network/temporary HTTP errors, call `retryPending()` before emitting another event. Correct deterministic 4xx/409 errors rather than retrying the same rejected packet. If ticket exchange fails, request a fresh launch from the player shell instead of retrying the ticket.

## Player-shell responsibilities
- Backend creates a short-lived, single-use launch ticket scoped to authenticated user + game + exact version + session.
- Shell sends bootstrap with the exact game origin as `targetOrigin`; never use `*`.
- Server validates ticket, session ownership, audience, expiry, sequence, rate limits, event schema and replay/idempotency.
- Never log the ticket or session-event credential, or place either in a URL, shared cookie, localStorage, or analytics.

## API contract

1. Exchange:
   `POST /game-sessions/{sessionId}/exchange`
   - Header: `Authorization: Bearer <single-use-launch-ticket>`
   - Response: `{ "session_id": "<UUID>", "event_token": "<opaque-token>", "expires_at": "<RFC3339>" }`

2. Events:
   `POST /game-sessions/{sessionId}/events`
   - Header: `Authorization: Bearer <session-event-credential>`
   - Body follows the event schema documented in `docs/GAME_SESSION_SECURITY_CONTRACT.md`.

**Implementation status:** This SDK implements the client-side exchange protocol and tests. The API endpoints and runtime persistence schema are not implemented yet; this package does not make production game launch available.
