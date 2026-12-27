# Krikbuzz Live architecture

[Home](README.md) · [Judging guide](EVALUATION.md) · [HTTP and WebSocket reference](docs/reference.md#http-and-websocket-contract) · [Deployment](docs/reference.md#test-and-deploy)

A fan can miss several deliveries, switch pages and still resume the same chase. Every competition has a **durable sequence** that continues across games. Postgres in production or SQLite locally records the order, WebSockets carry the live events, and the browser remembers the last delivery it applied.

[Production](#hosted-deployment) · [Transfer](#reducing-database-transfer) · [Migration](#database-migration) · [Local setup](#system-map) · [Scoring](#one-delivery) · [Replay](#reconnect-and-replay) · [Storage](#data-model) · [Predictions](#predictions) · [AI](#ask-the-match) · [Redis](#two-processes-with-redis) · [Scale](#at-100000-fans)

## Hosted deployment

[Krikbuzz Live](https://krikbuzz-live-delta.vercel.app/live) runs on Vercel Hobby with a shared Neon Free database. Every instance serves HTTP and WebSockets. All six competitions share the same fan accounts and signing keys. Each competition has its own delivery sequence, chat, predictions and replay history.

```mermaid
flowchart TB
    Fans["Phones and browsers"]
    subgraph Gateway["Vercel gateway · one per active instance"]
        API["API and match simulator"]
        Room["Room cache and socket hub"]
        Listener["One listener for six competitions"]
        API -->|After commit| Room
        Listener -->|Ordered events| Room
    end
    Fans <-->|HTTPS| API
    Fans <-->|WebSockets| Room
    API <-->|Pooled queries and writes| DB[("Active Neon Postgres")]
    DB -->|Direct LISTEN connection| Listener
    DB -->|Journal and replay reads| Room
    classDef store fill:#1b391e,stroke:#95d448,color:#ffffff
    classDef service fill:#172c46,stroke:#68b6ff,color:#ffffff
    class DB store
    class API,Room,Listener service
```

### Database selection

[The Vercel entry point](server/vercel.js) picks the first configured query URL in the table, reading each row from left to right. It selects the listener from that same row. Connection strings stay in Vercel’s server-side environment.

| Priority | Queries and writes | Optional direct listener |
| --- | --- | --- |
| 1 · Current production | `LIVE_DATABASE_URL` or `LIVE_POSTGRES_URL` | `LIVE_DATABASE_URL_UNPOOLED` or `LIVE_POSTGRES_URL_NON_POOLING` |
| 2 · Standard deployment | `DATABASE_URL` or `POSTGRES_URL` | `DATABASE_URL_UNPOOLED` or `POSTGRES_URL_NON_POOLING` |

Production requires a query URL. Without a direct listener, gateways poll the selected database’s journal. A failed query keeps the same database selected. Switching databases requires a deliberate migration and redeployment.

### Commit and notification order

1. **Claim the next ball.** The [Postgres repository](server/postgres.js) locks the due competition row with `FOR UPDATE SKIP LOCKED`. The winning worker advances the sequence and settles any predictions in the same transaction as the ball, snapshot and journal entry.
2. **Notify gateways.** The writer calls [Postgres NOTIFY](https://www.postgresql.org/docs/current/sql-notify.html) inside that transaction. On commit, listeners receive the journal ID, public ball and any over-start marker. A gateway can forward a contiguous notification immediately and skip its duplicate during journal replay.
3. **Recover gaps.** The [journal reader](server/journal.js) retrieves committed batches in order. After 180 ms a stalled read can overlap one more read. A shared cursor discards duplicates. The journal retains about two minutes of events. Returning fans replay from the permanent delivery tables.

### Reducing database transfer

The original simulator fetched all previous deliveries in the current game on every tick. At ball 120, that meant downloading 119 earlier rows again. The [transfer fix](https://github.com/thekingayu/krikbuzz-live/commit/dc9f178) changed four reads.

| Path | What crosses the database connection |
| --- | --- |
| Scoring | Each worker keeps the current game’s committed rows per room. It requests only the missing sequence range, checks the row count and starts a fresh list when the game changes. |
| Snapshot | Postgres compares the row version (`xmin`) with the cached version. A match lets the worker reuse its snapshot. The locked database row still decides who can write. |
| Peer delivery | The journal query omits the derived scorecard from delivery events. Peers rebuild it from match metadata and recorded balls using the [same scoring function](shared/scoreboard.js). Admin resets retain their full snapshot. |
| Match directory | The query selects fixture details and score summaries for the six match cards. Full batting and bowling figures load with the selected match. |

With viewers present, the simulator checks its schedule every 150 ms. A connected listener wakes the gateway on each ball and spaces routine journal polls at least 550 ms apart. Without the listener the journal check runs on each tick. Optional Redis signals can also trigger a read.

**Local measurement · 300 simulated deliveries per run**

| Workers | Bytes received before | Bytes received after | Reduction |
| --- | ---: | ---: | ---: |
| One | 16,554,920 | 240,541 | **98.5%** |
| Two | 21,286,075 | 890,238 | **95.8%** |

An accelerated local test used the same seeded deliveries before and after the change. It counted incoming PostgreSQL socket bytes across workers after startup. Both workers received all 300 sequences in order and produced matching scorecards. The figures describe this workload. Actual monthly usage also includes connection setup, archive queries, fan traffic and replay.

### Database migration

On **27 December 2026**, the original project reached its monthly public transfer allowance. The [production switch](https://github.com/thekingayu/krikbuzz-live/commit/c6b698e) moved both queries and notifications to a second project in the same account and region. Neon Free provides [5 GB of monthly public transfer per project](https://neon.com/docs/introduction/plans). Exhausting the active project’s quota can suspend database access until the next billing period.

| Verification | Observed result |
| --- | --- |
| Initial copy | A consistent snapshot contained **52,626 rows across 31 tables**, including **52,254 deliveries**. Row counts and checksums matched. The new gateway started with a fresh transient journal. |
| Fan records | **92 of 92** original account, chat and prediction records matched after the switch. An existing fan signed in and read chat, predictions and the leaderboard. |
| Live replay | The first T20I connection timed out. It passed on retry, then all six streams passed together. Each replay crossed the migration boundary and continued with new balls. |
| Overlapping sessions | Old sockets generated **140 T20I deliveries and one BBL delivery** after the snapshot. Some sequence numbers were already in use on the new streams. The migration saved these 141 deliveries, their match state and associated game records in `kb_continuity_archive` for recovery, outside the public feed. |

> [!IMPORTANT]
> The original project is a point-in-time recovery source. New writes go only to the active project. Before any return to the original database, reconcile new records and compare each competition’s sequence, then move both connection URLs together. Switching back by removing the `LIVE_` variables alone would expose stale data.

To check a deployment, open [the match directory](https://krikbuzz-live-delta.vercel.app/api/matches), note the `seq` for `demo` and connect to `/ws?matchId=demo&since=<seq>`. Confirm that new sequence numbers match `/api/matches/demo/balls?since=<seq>`. The health endpoint alone reports process availability.

### Authentication

Fan passwords are salted with bcrypt in a worker thread. The browser requests a public key and a one-time challenge, then encrypts the password with Web Crypto RSA-OAEP before sending it over HTTPS. The server binds the encrypted value to the email, challenge and action. A challenge expires in 90 seconds and can be consumed only once. The original JSON API remains available for contract clients. Never log request bodies or reuse the demo credentials.

## System map

The local server runs the same cricket rules and browser protocol with SQLite. The [hosted deployment](#hosted-deployment) uses Postgres for persistence, writer coordination and event delivery.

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
2. **Score.** The writer reconstructs the innings from committed deliveries, generates the next ball and assigns `seq = previous + 1`. Postgres protects this step with a row lock. SQLite uses an immediate transaction. The writer stores the ball, advances the match cursor and saves an immediate commentary line.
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
    participant DB as Delivery store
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

A competition ID and game number identify a scorecard. The [local SQLite schema](server/schema.sql) stores both as columns. Postgres uses competition-specific tables for deliveries and archived games. The [fixture generator](shared/fixtures.js) schedules every pairing once per season and reverses batting order the following season. The original `demo` keeps Mumbai batting first. Each game captures its teams, XIs, venue, round and season. SQLite saves that snapshot in `fixtures`. Postgres saves it with the current state and then the archived game. Analytics and replay use the stored XI.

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

### Production tables

The [Postgres schema](server/postgres.js) uses the names below for Classic. Other competitions add their own prefix to the delivery, game, event, pick and chat tables. For example, IPL uses `kb_ipl_balls` and World Cup uses `kb_world_cup_balls`.

| Table | Stored data |
| --- | --- |
| `kb_state` | One row per competition with the next deadline and a snapshot containing the fixture, current score, sequence and summaries. |
| `kb_balls`, `kb_games` | Permanent deliveries keyed by sequence, commentary in each delivery payload, and archived fixtures and results keyed by game. |
| `kb_events` | Short-lived batches for ordered delivery across workers. |
| `kb_picks`, `kb_chat` | Picks unique to a fan, game, innings and over, plus accepted chat messages. |
| `kb_users`, `kb_settings`, `kb_challenges`, `kb_budget`, `kb_moderation`, `kb_push` | Shared accounts, signing material, login challenges, usage limits, moderation records and notification subscriptions. |

### Local SQLite tables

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

- **Accounts.** Signup creates a fan. The server hashes passwords with bcrypt. The [auth middleware](server/auth.js) verifies a seven-day HS256 bearer token and looks up the user in the active database. Only an administrator can access the dashboard data or change the simulator.
- **Private results.** Public match sockets can send an `auth` message after opening. The hub checks the token and sends `prediction_result` only to sockets associated with that user. The token stays out of the URL.
- **Posting.** A signed-in fan may submit five messages of up to 400 characters in a rolling ten seconds. The database records attempts before moderation. Throttling returns **429** with `Retry-After`. A block returns **422** and records a reason without storing the blocked body. An accepted message is saved before publication.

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

The single-stream benchmark exercises **50 concurrent clients**. The [six-stream benchmark](scripts/leagues-load.js) uses **300 connections** across six competitions. Sustained traffic from 100,000 fans remains untested.

| Likely pressure point | What to measure | Next change |
| --- | --- | --- |
| Fan-out on one event loop | Open file descriptors, heap, event-loop delay and outbound bandwidth | Split sockets across gateways behind a load balancer. Serialize each update once and combine nonessential events. |
| A reconnect surge after network loss | Replay query rate, backlog size, time to catch up | Extend the existing sharing of in-flight reads with a bounded cache of recent replay ranges. Retain jittered retries and durable replay. |
| Postgres load and transfer | Bytes returned per delivery, replay volume, pool wait time and transaction duration | Partition long histories, batch archive reads and measure how much traffic each additional gateway adds. |
| Shared chat and question traffic | Rejection rates, queue depth, model latency and budget exhaustion | Share process-local request limits across gateways. Isolate moderation workers and keep bounded per-match generation budgets. |
| End-to-end latency | Client receipt percentiles, missing sequences and delivery gaps during failover | Test across networks with synchronized clocks and controlled reconnect waves. Track client receipt separately from dispatch. |

For a first estimate, 100,000 connected fans at one delivery every 2.5 seconds require **40,000 ball messages per second on average**. Each delivery also produces a commentary event and a scoreboard, bringing the baseline to about **120,000 messages per second** before chat, heartbeats, wickets, replay and prediction updates. Each ball creates a burst, so average throughput alone cannot establish one-second delivery.

---

[Return to the README](README.md) · [Check the recorded results](EVALUATION.md#measured-locally) · [Configure and run](docs/reference.md)
