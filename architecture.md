# Krikbuzz Live architecture

[Home](README.md) · [Judging guide](EVALUATION.md) · [HTTP and WebSocket reference](docs/reference.md#http-and-websocket-contract) · [Deployment](docs/reference.md#test-and-deploy)

A fan can miss several deliveries, switch pages and still resume the same chase. The key is a **durable sequence per match**. Postgres in production or SQLite locally records the order, WebSockets carry the live events, and the browser remembers the last delivery it applied.

[System](#system-map) · [Scoring](#one-delivery) · [Replay](#reconnect-and-replay) · [Storage](#data-model) · [Predictions](#predictions) · [AI](#ask-the-match) · [Redis](#two-processes-with-redis) · [Scale](#at-100000-fans)

## Hosted deployment

[The deployed match](https://krikbuzz-live-delta.vercel.app/live) uses [a Postgres repository](server/postgres.js). Each Vercel instance handles HTTP and WebSocket traffic. All instances use the same account records, signing keys, predictions, chat, scores and replay history.

```mermaid
flowchart TB
    Fans[Phones and browsers] --> A[Vercel instance A]
    Fans --> B[Vercel instance B]
    A <--> DB[(Neon Postgres)]
    B <--> DB
    DB --> Journal[Committed events]
    Journal --> A
    Journal --> B
```

Each active gateway can listen on a dedicated Neon session. The writer calls [Postgres NOTIFY](https://www.postgresql.org/docs/current/sql-notify.html) in the same transaction that stores the ball. Only the public over marker, ball and journal ID enter the notification. A gateway that gets the next ID immediately forwards those events and skips their copies during the ordered journal read. Lost subscriptions, gaps and additional events use the persistent journal. The session closes after the last viewer leaves.

A transaction claims the due match row with `FOR UPDATE SKIP LOCKED`. Only the winner advances the sequence, settles due predictions and records the new state and events. One SQL statement stores the ball, snapshot and journal entry. Once the transaction commits, the writer can dispatch that entry directly if its ID follows the last consumed entry. Any gap falls back to an ordered journal read. Publication runs independently of the simulator. At most two journal reads may run together. If one is still pending after 180 ms, the next check may use a second pooled connection. Both reads share a cursor that drops any late duplicate. A wake-up during a read triggers a follow-up check. Each gateway checks the short-lived event log every 150 ms while it has viewers. Optional Redis notifications can wake that check sooner. Gateways share one read across simultaneous socket opens. The two-minute journal is separate from the persistent ball history used for replay.

Fan passwords are salted with bcrypt in a worker thread. The browser requests a public key and a one-time challenge, then encrypts the password with Web Crypto RSA-OAEP before sending it over HTTPS. The server binds the encrypted value to the email, challenge and action. A challenge expires in 90 seconds and can be consumed only once. The original JSON API remains available for contract clients. Never log request bodies or reuse the demo credentials.

## System map

```mermaid
flowchart TB
    Web["Fan on phone or desktop"]
    Cache["Service worker and local storage"]
    API["Express API"]
    Hub["WebSocket hub"]
    Sim["T20 simulator"]
    DB[("SQLite in WAL mode")]
    Bus["Local events or Redis"]
    AI["Optional Gemini calls"]
    Push["Wicket notifications"]

    Cache <--> Web
    Web -->|HTTP requests| API
    Hub -->|Ordered balls and updates| Web
    API <-->|Read and write| DB
    API -->|Chat and picks| Bus
    Sim -->|Commit a delivery| DB
    Sim -->|After commit| Bus
    Bus --> Hub
    DB -->|Replay| Hub
    API <-->|Questions and moderation| AI
    Sim -.->|Commentary and highlights| AI
    Sim -.-> Push
    classDef fan fill:#172c46,stroke:#68b6ff,color:#ffffff
    classDef store fill:#1b391e,stroke:#95d448,color:#ffffff
    classDef optional fill:#412e18,stroke:#eea960,color:#ffffff
    class Web,Hub,API fan
    class DB,Bus,Sim store
    class AI,Push optional
```

For local development a single Node process is enough to run the demo. [Express](server/app.js) serves the Vite build, handles HTTP and attaches the socket hub to the same listener. Eleven page URLs share the React session during normal navigation. [Route definitions](shared/pages.js), [build entries](vite.config.js) and [client state](client/live.js) keep direct loads and internal navigation consistent.

| Boundary | Responsible code | Contract |
| --- | --- | --- |
| Browser | [Live state](client/live.js), [analytics](client/DataPages.jsx), [match tools](client/MatchTools.jsx) | Apply ordered deliveries, merge commentary by sequence and display derived views. |
| Match engine | [Scheduler](server/simulator.js), [scoring](shared/scoreboard.js), [cricket rules](shared/cricket.js) | Generate one ball at a time and reconstruct the score from recorded deliveries. |
| Persistence | [Repository](server/repository.js), [schema](server/schema.sql) | Serialize writes, preserve the sequence and settle each eligible pick once. |
| Distribution | [Pub/sub](server/pubsub.js), [hub](server/hub.js) | Route committed events to sockets following that match. |
| Language features | [AI service](server/ai.js), [questions](shared/questions.js), [validators](server/grounding.js) | Compute a fact first, then check any proposed rewrite before using it. |

## One delivery

1. **Schedule.** The simulator checks leadership, pause state and the next deadline. The default interval is 2,500 ms. An administrator can set 100–3,000 ms.
2. **Score.** An immediate SQLite transaction reads the current game, reconstructs the innings, generates a delivery and assigns `seq = previous + 1`. It stores the ball, advances the match cursor and writes an immediate commentary line.
3. **Settle.** If the over closes, the same transaction awards points. If the innings ends, it records three highlights and schedules the transition. A failed transaction rolls back its changes.
4. **Publish.** After commit, the simulator emits the ball, local commentary and scoreboard. Other events include the start of an over, a wicket, prediction results, leaderboard and innings summary when applicable.
5. **Enrich.** Optional commentary jobs and wicket notifications run separately. A validated rewrite updates the same sequence. It cannot add a delivery or change the score.

### Scorekeeping

| Quantity | Rule | Example from [game 17](docs/match-17.csv) |
| --- | --- | --- |
| Team total | Sum of bat runs and extras | Mumbai finished on 180/5. |
| Overs | Completed groups of six legal balls, then the remainder | Delhi's 97 legal balls display as **16.1**, meaning 16 overs and one ball. |
| Current rate | Team runs × 6 ÷ legal balls, or zero before a legal ball | At 148/1 after 78 legal balls, Delhi scored **11.38** per over. |
| Required rate | Runs needed × 6 ÷ remaining legal balls during the chase | Chasing 181 with 33 needed off 42, Delhi required **4.71** per over. |

Wides and no-balls increment the sequence without consuming a legal ball. A wide preserves a pending free hit. Byes and leg-byes count for the team and stay off the bowler's figures. An innings finishes at 120 legal balls, ten wickets or a successful chase. The second innings and next game start on scheduled deliveries. Resets and game changes preserve the match sequence.

The [sample CSV](docs/match-17.csv) numbers its own rows from 1 to 224 and uses zero-based overs. It contains only cricket fields. The live API uses the continuous match sequence.

## Reconnect and replay

Suppose a phone applied ball **812**, lost signal and reconnected when the database had reached **815**. Ball **816** arrives while the replay is running.

```mermaid
sequenceDiagram
    participant Fan as Returning fan
    participant Hub as Socket hub
    participant DB as SQLite
    participant Live as Live channel
    Fan->>Hub: Connect with matchId=demo and since=812
    Hub->>Hub: Join match and buffer live events
    Hub->>DB: Read committed sequence
    DB-->>Hub: Head is 815
    Hub-->>Fan: hello with head and cursor
    Hub->>DB: Read 813 through 815 in order
    Live-->>Hub: 816 arrives during replay
    Hub->>Hub: Hold 816 in buffer
    DB-->>Hub: 813, 814, 815
    Hub-->>Fan: Deliver 813, 814, 815
    Hub->>Hub: Flush buffer and skip duplicates
    Hub-->>Fan: Deliver 816
    Hub-->>Fan: Scoreboard with caughtUp=4
    Live-->>Hub: 817
    Hub-->>Fan: Deliver 817 directly
```

**Why subscribe first?** Reading the database and subscribing afterwards leaves a gap in which a new delivery could escape both paths. The [replay gate](server/hub.js) joins the match before it reads the head. It sends rows in batches of up to 256, then drains the buffer. For each ball it applies these rules in order.

| Incoming sequence | Hub behaviour |
| --- | --- |
| At or below the last sent sequence | Skip the duplicate, including a delayed pub/sub copy. |
| Exactly one above the last sent sequence | Send and advance the cursor. |
| More than one above the last sent sequence | Close the connection so the client can recover from its last applied ball. |

Hosted workers read the scoreboard and latest committed event ID together. The socket replays missed deliveries from the balls table and discards journal batches through that ID. This prevents a worker returning from idle from sending old scoreboards again. Live latency counters count only deliveries sent to connected fans.

The app requests `compact=1`. Each live ball carries the server totals for runs, wickets and legal balls. The browser uses the [same scoring function](shared/scoreboard.js) and immediately requests a snapshot on mismatch. A full scorecard follows each completed over, innings change or catch-up. A fresh commentary line can replace the local line asynchronously. Default WebSocket subscribers continue to receive every scoreboard.

On busy connections the hub sends the ball first, then spreads supporting frames across a 20–65 ms window. Subsequent events keep their order. Replay bypasses this window. Where supported, the hub compresses public scoreboard frames of at least 1 KiB using WebSocket per-message deflate. Ball frames bypass compression. Clients without the extension receive the same JSON.

**Recovering a delayed ball.** The [browser transport](client/stream.js) watches scoreboard progress independently of pings, chat and commentary. Once it has received a live ball, a visible tab makes a single HTTPS request if the next ball is overdue by 280–340 ms. The random delay spreads requests across fans. The request expires after 800 ms. The socket stays open, and the first valid update wins. A late copy of the same sequence advances the socket cursor without replaying the ball on screen. Healthy streams skip this request.

**Recovering a silent stream.** At the standard 2.5-second match pace, 3.8 seconds without socket progress starts an HTTP catch-up and replaces the stalled socket without waiting for its close handshake. While disconnected, the browser requests just the missing current-game balls with the new snapshot every 1.25 seconds after the previous request finishes. A late response cannot overwrite a newer delivery. Once the new socket advances the score, the polling stops. A tab returning to the foreground checks immediately. On a cold visit with a cache over one minute old, the client loads the active match in one request before opening a new socket at its current sequence. This avoids replaying unrelated games from a previous day.

The browser stores the cursor and retries with exponential backoff and jitter. A first visit fetches the current snapshot and its history. If a saved cursor is ahead of the database, the server closes with code `4001` and the browser reloads a fresh snapshot. For HTTP replay, `GET /api/matches/demo/balls?since=812` is exclusive and returns up to 5,000 rows. While `hasMore` is true, use the final row's `seq` for the next page.

**Delivery guarantees.** The replay guarantee applies to stored balls. Reactions are transient. Chat and prediction history have their own HTTP endpoints. A slow socket pauses replay above 256 KiB of pending output. The send guard terminates a connection above 1 MiB. The hub sends a protocol ping every two seconds, allows 30 seconds for a pong and keeps JSON heartbeats at 20 seconds. A server crash between commit and publication can delay a ball until a reconnect or the next detected gap.

[Replay code](server/hub.js) · [Browser recovery](client/live.js) · [Reconnect check](scripts/reconnect.js) · [Edge tests](test/edge.test.js)

## Data model

The [schema](server/schema.sql) uses `match_id` for a competition stream and `game` for one contest within it. The pair identifies the scorecard. The [fixture generator](shared/fixtures.js) schedules every pairing once per season and reverses batting order the following season. The first side bats first. The original `demo` keeps Mumbai batting first. Each game captures its teams, XIs, venue, round and season. SQLite saves that snapshot in `fixtures`. Postgres saves it with the current state and then the archived game. Analytics and replay use the stored XI.

### How competitions stay separate

The 27 December follow-up [multiplexes delivery notifications](server/signals.js). A gateway listens to the six fixed PostgreSQL topics on one session and routes each message only to its matching room. Optional Redis wake-ups share a publisher and subscriber. After a listener reconnects, each active room immediately checks its durable journal. Identical simultaneous replay requests within one room and range reuse a pending read. The server discards it when the query finishes.

The [room registry](server/app.js) opens a simulator and an event bus on first use of each allowed competition ID. [Postgres](server/postgres.js) shares a connection pool and accounts, signing keys, anti-abuse limits and model budgets. Each competition has its own state row, event journal, notification topic and tables for deliveries, picks, games and chat. Only predefined identifiers select a namespace. The original Classic tables and sequences stay in place. On Vercel a stream can sleep between visits. Active viewers drive simulation and a due-row lock elects the writer for each delivery.

The [socket hub](server/hub.js) subscribes to the selected competition. Sequence numbers increase across games within that competition. Browsers keep a separate score, sequence, bookmarks and recent archive for each stream. Switching competitions reopens the socket with that stream’s own cursor. Wicket push follows the last competition enabled on the device.

History merges the most recent records by finish timestamp and competition ID. Season and completion filters run before pagination. [Standings](shared/archive.js) count completed games in a single season. [League tests](test/fixtures.test.js) exercise concurrent rooms, replay, rotation and questions about historical players.

```mermaid
erDiagram
    MATCHES ||--o{ BALLS : records
    MATCHES ||--o{ PREDICTIONS : accepts
    MATCHES ||--o{ CHAT_MESSAGES : contains
    MATCHES ||--o{ INNINGS_SUMMARIES : archives
    BALLS ||--o| COMMENTARY : describes
    USERS ||--o{ PREDICTIONS : makes
    USERS ||--o{ CHAT_MESSAGES : posts
```

| Table | Integrity or purpose |
| --- | --- |
| `matches` | One row per stream with game, innings, sequence, status, speed and resume deadline. |
| `balls` | Primary key `(match_id, seq)`. An index on match, game, innings and sequence supports historical reads. |
| `commentary`, `model_commentary` | One line per delivery and a separate marker for accepted model output. |
| `predictions` | Unique per match, game, user, innings and over. Stores the bucket, settlement flag, runs and points. |
| `innings_summaries` | One set of three highlights for each match, game and innings. A second-innings summary identifies a completed game. |
| `users`, `chat_messages`, `chat_attempts`, `moderation` | Account identity, accepted messages, shared rate-limit timestamps and moderation reasons. |
| `settings`, `subscriptions`, `model_usage` | Instance secrets, browser push details and quota reservations. Protect the database and its backups. |

SQLite uses write-ahead logging, foreign keys and a five-second busy timeout. Two processes on one host can share the same database file. A single writer serializes competing updates, which keeps the short prediction and delivery transactions ordered.

## Predictions

A prediction targets **only the next unstarted over**. The interface numbers overs from 1. The API counts from 0. For example, this body selects the 6–10 range for the 14th over of the chase.

```json
{ "innings": 2, "over": 13, "bucket": "6-10" }
```

```mermaid
flowchart LR
    Open["Next over open"] -->|One pick per fan| Pick["Pick saved"]
    Pick -->|First delivery| Lock["Locked"]
    Lock -->|Six legal balls or innings ends| Score["Settle once"]
    Score --> Private["Private result"]
    Score --> Board["Live leaderboard"]
```

The prediction transaction re-reads the match under its write lock. If the delivery committed first, the server rejects the late pick with **409**. Even an opening wide locks the over. Duplicate requests also return **409**. The server publishes the aggregate poll after accepting a pick.

When the over ends, settlement updates rows with `scored = 0`. A chase can finish on a partial over. That over counts. An administrative reset can leave an unstarted over without a result. The leaderboard spans games in the same match and orders by total points, exact picks and then user ID.

| Your pick ↓ / Actual runs → | 0–5 | 6–10 | 11+ |
| --- | ---: | ---: | ---: |
| **0–5** | 10 | 3 | 0 |
| **6–10** | 3 | 10 | 3 |
| **11+** | 0 | 3 | 10 |

[Over selection and points](shared/cricket.js) · [Transactions](server/repository.js) · [Concurrency tests](test/rubric.test.js)

## Ask the match

Fans can dictate with their browser or record a short question. In the recorder, the clip stays on the device until the fan selects **Transcribe**. The voice endpoint accepts at most eight seconds of mono 16 kHz PCM WAV, limits requests to three per minute per user or IP on each instance, and uses the shared model budget. [Gemini audio transcription](https://ai.google.dev/gemini-api/docs/audio) returns editable text. Krikbuzz does not persist the clip. The fan submits the question separately through the same recorded-fact checks used for typed questions.

> Who is the highest scorer from previous to previous match?

In the recorded demo, game 19 was live. The second most recent completed game was 17. The server compared batters across its two innings and found **Ishaan Patel, 101 off 60**. A reset in between would have been skipped.

1. **Resolve the game.** The [archive parser](shared/archive.js) recognizes a game number, a relative phrase or the selected game. Explicit text overrides the picker. If history is too short, the response tells the fan which completed games are missing.
2. **Select the question.** Local rules identify supported statistics. For an unknown phrasing, Gemini can choose from an enumerated set of intents. The application validates the choice and rejects unsupported requests.
3. **Calculate the fact.** [Question handlers](shared/questions.js) use a scoreboard or application-owned parameterized SQL scoped to the selected game. Aggregate reads stop at the snapshot sequence. New deliveries cannot change the fact midway through the request.
4. **Check the wording.** Gemini can rephrase the computed fact. [The validator](server/grounding.js) compares quantities and player names in order and normalizes a small list of equivalent phrases. A changed unit, swapped statistic, extra claim or invalid response causes the server to return the computed fact.
5. **Handle offline requests.** [Offline handlers](shared/offline.js) answer supported questions from saved records. Visiting Ask online also caches the two preceding completed games. A missing record stays unavailable.

### Commentary, moderation and cost controls

| Path | Immediate behaviour | Optional model work |
| --- | --- | --- |
| Ball | Store a local sentence with the delivery. | Send only batter, bowler, runs, extras and dismissal fields. Validate the players, numbers and outcome. Replace that line by sequence if accepted. |
| Innings | Save the final score, leading batter and leading bowler. | Accept exactly three rewrites only if each passes the fact check. |
| Ask | Compute supported facts and refuse unrelated questions. | Classify uncertain requests and check rewrites within a roughly four-second budget. |
| Chat | Apply local abuse and spam checks. | Check eligible text against a structured moderation response with a two-second deadline. A provider failure leaves the local verdict in force. |

The [model service](server/ai.js) allows three active background jobs and up to 32 queued. Defaults allow 48 calls per 24 hours, at most six attempts per minute and 150 seconds between commentary attempts. Commentary and summaries together can use at most 24 calls. The last six slots are reserved for questions, transcription and moderation. Postgres shares these reservations across production instances. Local installations use SQLite. A provider 429 puts that process into a one-minute cooldown. In single-process mode, automatic generation pauses when no fans are connected.

Gemini generated [reusable phrases](shared/cricket.js) for the simulator’s delivery types. We reviewed them for player roles and cricket terminology. The immediate line combines a phrase with the actual delivery data. [Tests](test/rubric.test.js) exercise 108 combinations. Only an accepted, separate per-ball API response sets the live Gemini badge.

These application limits help conserve quota. The provider controls actual availability and billing. Keys stay server-side. With Gemini enabled, relevant text or cricket data leaves the server. Without a key, local rules remain active and may miss subtle abuse. [Real API checks](scripts/gemini.js) use synthetic records and fail if a local fallback hides a missing model response.

## Identity and fan chat

The hosted database runs each chat rate check and each Gemini budget reservation as a single statement. A suspended worker cannot hold the quota lock between requests. If the budget check fails or takes more than 500 ms, the app skips the model call. Local moderation and recorded match facts remain available. Postgres commits an accepted message and its ordered event in the same statement, then the gateway broadcasts it. A delayed simulator tick cannot hold up a chat request.

- **Accounts.** Signup creates a fan. The server hashes passwords with bcrypt. The [auth middleware](server/auth.js) verifies a seven-day HS256 bearer token and looks up the user in SQLite. Only an administrator can access the dashboard data or change the simulator.
- **Private results.** Public match sockets can send an `auth` message after opening. The hub checks the token and sends `prediction_result` only to sockets associated with that user. The token stays out of the URL.
- **Posting.** A signed-in fan may submit five messages of up to 400 characters in a rolling ten seconds. SQLite records attempts before moderation. Throttling returns **429** with `Retry-After`. A block returns **422** and records a reason without storing the blocked body. An accepted message is saved before publication.

## Offline use and wicket alerts

The [service worker](client/public/sw.js) caches the shell, hashed assets, icons and team art. It excludes API requests from this cache. The browser stores the recent scorecard and feed separately. During an outage, fans can read the last saved match. Posting and predicting require a connection. When connectivity returns, the browser resumes from its cursor.

Opt-in Web Push uses VAPID credentials and validated browser endpoints. The [notification sender](server/notifications.js) limits delivery to six concurrent sends, expires stale work after 45 seconds and removes subscriptions on a 404 or 410. A foreground alert remains available in the app. Background delivery, installation, dictation and speech playback depend on the device and permissions.

## Two processes with Redis

```mermaid
flowchart TB
    Proxy["nginx on localhost:8080"]
    A["App 1 and socket hub"]
    B["App 2 and socket hub"]
    R["Redis pub/sub and leader lease"]
    DB[("Shared local SQLite volume")]
    Proxy --> A
    Proxy --> B
    A <--> R
    B <--> R
    A <--> DB
    B <--> DB
```

[Compose](docker-compose.yml) runs both app processes on **one host**. [nginx](nginx.conf) forwards HTTP and WebSocket upgrades. Each process subscribes to the same Redis channel and fans events out to its local sockets. Both processes use the same local SQLite volume for ordered history, account state, chat limits and prediction settlement.

The [Redis adapter](server/pubsub.js) claims `krikbuzz:leader` with an owner token and a 1.8-second lease. It checks ownership every 400 ms and stops considering itself leader after 1.4 seconds without confirmation. The replacement schedules from the most recent stored delivery. `REDIS_PREFIX` isolates channels and lease names between deployments.

Redis pub/sub is transient. If publication fails, SQLite retains committed rows. A later sequence gap triggers replay. The lease reduces competing simulators but cannot provide a hard fencing guarantee under arbitrary process pauses. Separate hosts need shared transactional storage and stronger coordination before this design can span machines.

### What the measurements mean

`GET /api/metrics` reports connected clients, delivery counters, slow-client drops and latency measured from the delivery timestamp through local dispatch. The 95th percentile uses the latest 500 samples on that process. [The load script](scripts/loadtest.js) instead timestamps receipt at each client. Remote checks query the server clock five times and report a conservative upper bound on delivery time.

| Failure or stress case | How to check it | Expected observation |
| --- | --- | --- |
| A fan disconnects during play | [Reconnect script](scripts/reconnect.js) | Contiguous missed balls, followed by a new live ball |
| A match rolls over at high speed | [Traffic script](scripts/traffic.js) | Sequence remains continuous across innings and games |
| The Redis leader exits | [Cluster script](scripts/cluster.js) | Surviving clients receive the next sequence after takeover |
| A generated answer changes a number | [Guardrail tests](test/rubric.test.js) and [recorded fact tests](test/edge.test.js) | Application returns the computed fact |
| A browser loses its connection | [Manual walkthrough](EVALUATION.md#a-four-minute-demo) | Saved score and supported questions remain available |

## At 100,000 fans

The local checks exercised **50 concurrent clients**. The next steps below are a capacity plan. A sustained 100,000-client run remains unverified.

| Likely pressure point | What to measure | Next change |
| --- | --- | --- |
| Fan-out on one event loop | Open file descriptors, heap, event-loop delay and outbound bandwidth | Split sockets across gateways behind a load balancer. Serialize each update once and combine nonessential events. |
| A reconnect surge after network loss | Replay query rate, backlog size, time to catch up | Keep a recent per-match ring buffer on gateways and coalesce identical history reads. Retain jittered retries and durable replay. |
| SQLite write contention and long history | Transaction time, lock waits, checkpoint duration and disk growth | Move the repository to shared Postgres with per-match sequencing, transactional publication and partitioned history. |
| Shared chat and question traffic | Rejection rates, queue depth, model latency and budget exhaustion | Share process-local request limits across gateways. Isolate moderation workers and keep bounded per-match generation budgets. |
| End-to-end latency | Client receipt percentiles, missing sequences and delivery gaps during failover | Test across networks with synchronized clocks and controlled reconnect waves. Track client receipt separately from dispatch. |

For a first estimate, 100,000 connected fans at one delivery every 2.5 seconds require **40,000 ball messages per second on average**. Each delivery also produces a commentary event and a scoreboard, bringing the baseline to about **120,000 messages per second** before chat, heartbeats, wickets, replay and prediction updates. Each ball creates a burst, so average throughput alone cannot establish one-second delivery.

---

[Return to the README](README.md) · [Check the recorded results](EVALUATION.md#measured-locally) · [Configure and run](docs/reference.md)
