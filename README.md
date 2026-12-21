# Krikbuzz Live

Krikbuzz Live follows a simulated T20 between the Mumbai Mavericks and Delhi Dynamos. The players, badges and match are fictional. Mumbai bat first. The next innings or game begins on the next scheduled delivery. The demo therefore keeps its 2.5-second rhythm through match boundaries.

See [the judging guide](EVALUATION.md) for a short demo, results from the local tests and the pre-deployment checklist.

## Run locally

Use Node.js 20 and npm. Install development dependencies as well as runtime packages, since the start command builds the browser app.

```sh
npm install && npm start
```

Open [the match centre](http://localhost:3000). The same process serves the React app, the HTTP API and native WebSockets. No API key, separate database process, internet connection after installation, or external font is needed. The first installation requires the npm registry and a compatible native SQLite binary or a local native compiler.

**Demo administrator** — `admin@krikbuzz.live` / `Admin@12345`. Log in, open the account menu and select **Admin dashboard**. Set a unique password and JWT secret before allowing public access. Sign up separately to try the fan role. The API ignores any role sent at signup and checks the signed token against the stored user on protected requests.

The live screen shows the current players and recent balls. Use **Full scorecard** for dismissals, bowling figures and the first innings during the chase. The active batter has an asterisk. The desktop header links to each page. Phones have a bottom bar with Live, Analytics, Predict, Ask and More. **More** opens every section, including History, Players, Feed, Chat and Board.

## Pages and analytics

Open [Live](http://localhost:3000/live), [Analytics](http://localhost:3000/analytics), [Players](http://localhost:3000/players), [History](http://localhost:3000/history), [Feed](http://localhost:3000/feed), [Predict](http://localhost:3000/predict), [Chat](http://localhost:3000/chat), [Ask](http://localhost:3000/ask) or [Board](http://localhost:3000/board). The admin dashboard uses `/admin`. Vite creates an HTML entry for every route. Express serves extensionless URLs. Ordinary internal link clicks keep the live socket and audio intact. Browser history, direct loads and older hash URLs also work.

- **Analytics** includes an over selector, cumulative runs and run rate, wickets, a boundary ring, dot balls, scoring phases and a colour-coded grid. The team switch selects the innings. Over 1 on the chart corresponds to over 0 in storage. A partial over includes only deliveries received. The live five-over summary includes the current over. Dot balls count legal deliveries with no runs, including wicket balls. Boundary share divides runs off fours and sixes by team runs.
- **Players** compares batting and bowling figures. Pick a pair from the selectors or choose a player on the leaderboard. Each pair of bars is proportional to the larger value for that measure. Longer bars carry no judgement about which performance is better.
- **History** lists earlier games and compares the completed games on the current page. Admin resets can create partial games, which are labeled separately. Select Analytics, Players or Ask on an archive card for a link with a stable `?game=` number.
- **Ask** supports “Who is the highest scorer from previous to previous match?”, “Who won the match before last?” and questions about a numbered game. Relative references count completed games before the current game and skip resets. An explicit reference overrides the picker. Archived top scorer covers both innings unless a team or innings is named. Open Ask while online to cache the two preceding completed games for offline questions. A new installation needs two completed games before a two-games-ago question can be answered.


- **Feed** filters by boundaries or wickets. Toggle Hinglish or open a recap of the last 12 deliveries. A reconnect recap uses the missed deliveries available in the current game.
- **Predict** uses one-based over numbers on screen and zero-based numbers in the API. The displayed timer estimates the next start. Extras, pauses and innings changes can move it. An exact range earns 10 points and a neighbouring range earns 3. The leaderboard spans games for the demo match. A run of 3 earns a streak, and 5 earns Oracle.
- **Replay** lets you scrub through the current match or a recent game. Filter by boundaries or wickets, change playback speed, and bookmark moments. Select a saved moment to jump back to that ball. Playback is a snapshot. The live feed continues in the background. Saved moments and preferences are local to this browser profile.
- **Matchups** compares a batter with each bowler they have faced. **Listen** reads highlights, over totals or every ball in English or Hindi when browser voices are available.
- **Chat** requires a login to post. Shared SQLite timestamps limit a fan to 5 attempts per rolling 10 seconds. The admin log contains reasons, names and timestamps, without blocked message bodies.
- **Ask** supports questions such as “Who is the top scorer?”, “How many boundaries in over 3?”, “What was the powerplay score?” and “What is the required rate?”. The default scope is the current innings. Ask for both innings for combined counts. Voice input depends on browser support and may require connectivity. The language selector controls dictation and read-aloud voices. Try “स्कोर क्या है?” or “सबसे ज्यादा रन किसने बनाए?” for Hindi responses. Common questions also work offline against the saved scorecard. Other Hindi requests may use an English answer. Only recorded match facts are available.
- **Match insights** contains runs by over, a cumulative worm, run rates and a run distribution ring. The win estimate uses the remaining deliveries, wickets and a smoothed first-innings projection or the chase requirement. It is illustrative, with no external odds.
- **Share** opens the device share sheet for a PNG where supported, otherwise it downloads the image. Wicket notifications are opt-in from the bell. The browser may need HTTPS or localhost for notifications, installation, speech, sharing and service workers.

## Free Tier Gemini setup

This local project reads `GEMINI_API_KEY` from the server environment or a private `.env`. The portable ZIP and Git bundle exclude the key. For another installation, open [Google AI Studio](https://aistudio.google.com/api-keys), select a project marked Free Tier, and store its key in the local `.env` alongside `package.json`. Use `GEMINI_MODEL=gemini-3.5-flash-lite`. Check [model pricing](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.5-flash-lite) and the [project tier](https://ai.google.dev/gemini-api/docs/billing) before using a key. Keep it out of browser code, URLs, shared files and version control.

After installing dependencies, run `npm run test:gemini` to request four real responses. The script uses an isolated in-memory match, one simulated delivery, one factual question and two synthetic messages. It verifies the returned content, HTTP status, persistence and model response counters. Local fallbacks fail the check. To retest selected cases, run `npm run test:gemini -- ask,block`. These deliberate tests use their own isolated budget and consume project quota. No real fan records are used.

The server asks Gemini to enrich a sample of deliveries. The app stores an immediate local line for every ball, including during provider outages. A Gemini badge marks accepted model answers and enriched feed lines. A missing badge means a local answer or line is shown. The admin dashboard shows call counts, timeouts and guardrail rejections. A 429 triggers a one-minute backoff. Google receives match inputs, questions or chat when enabled. Remove the key and restart for fully local processing.

## Configuration

Copy `.env.example` to `.env` only when overriding defaults. The server validates the configuration at startup. Keep the environment, private keys, account database and WAL files out of source control. The web build uses only local assets.

| Variable | Default | Purpose |
| --- | --- | --- |
| PORT | 3000 | One listener on 0.0.0.0, valid range 1–65535 |
| TRUST_PROXY_HOPS | 0 | Number of trusted proxy hops. Compose uses 1 behind its private nginx upstream. Enable only if all requests traverse that exact number of trusted proxies and the edge overwrites client-supplied forwarding headers |
| DB_PATH | ./data/krikbuzz.db | Local SQLite database in WAL mode |
| BALL_INTERVAL_MS | 2500 | Startup delivery interval in milliseconds, 100–3000 |
| ADMIN_EMAIL | admin@krikbuzz.live | Bootstrap account |
| ADMIN_PASSWORD | Admin@12345 | 8 or more characters, up to 72 UTF-8 bytes. Changing it updates that admin during startup |
| JWT_SECRET | Generated and stored in SQLite | HS256 secret, minimum 16 characters when supplied. Use a random value of at least 32 bytes and share it between replicas |
| CORS_ORIGIN | Same-origin browser access | Comma-separated origins or * |
| REDIS_URL | Empty | A redis:// or rediss:// URL selects distributed pub/sub and leader election |
| REDIS_PREFIX | Empty | Shared key and channel prefix. Use a distinct value for each deployment sharing a Redis server |
| GEMINI_API_KEY | Empty | Enables server-side Gemini features |
| GEMINI_MODEL | gemini-3.5-flash-lite | Model for optional generation |
| GEMINI_DAILY_CAP | 48 | Local rolling 24-hour request cap, persisted in SQLite. A maximum of six attempts per minute applies. Background generation stops once half the budget is used to prioritize questions and chat |
| GEMINI_COMMENTARY_SECONDS | 150 | Minimum time between attempts to enrich commentary. The single-instance server skips automatic generation when no fans are connected |
| VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY | Generated and stored in SQLite | Set both together for stable subscriptions across databases |
| VAPID_SUBJECT | mailto: plus admin email | Contact URI for Web Push |
| BASE_URL | http://127.0.0.1:3000 | Optional test-script endpoint. The scripts also respect PORT |
| CLIENTS / BALLS | 50 / 8 | Load-test sample |

The admin pause state, last ball, break deadline and game survive restarts. A restart restores the configured interval. Reset creates a fresh game immediately, leaving sequence numbers and archived records intact. A pick for an over that never starts receives no points.

## Architecture

```text
 React + Vite + Tailwind
        | HTTP /api               ^ WebSocket /ws
        v                         |
 Express ---- auth / limits    per-match hub <-------+
    |                             ^                  |
    v                             |                  |
 repository <---- simulator ---- PubSub --- Redis match:demo
    |                 |           |             |
    v                 |        in-memory     leader lease
 SQLite WAL           |
                template + bounded Gemini queue
                      |
                commentary / highlights / Web Push
```

- `shared/cricket.js` defines the squads, display labels, local commentary, over selection and bucket scoring.
- `server/repository.js` owns SQL and immediate write transactions. Each ball, sequence bump, template line, due prediction scores and final highlights commit together. Only committed deliveries are published. `server/score.js` rebuilds strike, batters, bowlers, partnership and rates from ordered deliveries. Wides and no-balls do not advance the legal-ball count. Byes and leg-byes do not count against the bowler.
- `server/pubsub.js` defines a small adapter contract. The default adapter delivers in-process. In Redis mode all instances subscribe to `match:demo`. A token issued using SET with NX and PX holds a 1.8-second lease, renewed every 400 ms with an ownership check. The local leader stops producing balls on renewal failure or after 1.4 seconds without confirmation. A replacement uses the last persisted delivery timestamp to resume. The Compose sample uses a shared Docker volume on **one host** for the two SQLite connections.
- `server/hub.js` reuses the same serialized live message for all matching sockets. It disconnects clients that exceed a 1 MiB send buffer. A protocol ping and pong detects dead peers every 20 seconds. The metrics endpoint reports connected clients, dispatched balls, deliveries, dropped connections, last and peak latency, and the 95th percentile over the latest 500 dispatches on this instance. Latency covers the ball timestamp before insertion through local fan-out. The load script measures receipt on each socket.
- `client/public/sw.js` caches the app shell, hashed bundles and graphics. The last game snapshot and feed are in local storage. During an outage, the scorecard remains readable and writes require a connection. Once online, the client replays missed sequence numbers. The install option appears in supporting browsers when their installation criteria are met. A foreground toast is always available. Opt-in Web Push uses browser subscriptions and VAPID with a Notification API fallback while open.
- `ARTWORK.md` records the original graphics and generation prompts. The two sprite sheets use CSS background positioning.

## HTTP and WebSocket contract

Routes return JSON. Send `Authorization: Bearer <token>` for user actions. Login and signup return a token and the public user fields. Errors use `{"error":"message"}`. Blocked chat adds a reason. Rate limits return Retry-After in seconds. Replace `:id` with `demo`.

| Method | Route | Body or result |
| --- | --- | --- |
| GET | /api/health, /api/metrics | Health and dispatch statistics |
| POST | /api/auth/signup | email, name, password |
| POST | /api/auth/login | email, password |
| GET | /api/auth/me | Signed-in user |
| GET | /api/matches, /api/matches/:id | Summary list or match with scoreboard |
| GET | /api/matches/:id/balls?since=0 | Up to 5,000 ascending balls and hasMore. Advance since to the last returned seq |
| GET | /api/matches/:id/games?before=20 | Up to 12 earlier games in descending order, excluding the cursor. Omit before to start at the latest archive |
| GET | /api/matches/:id/games/:game | Ordered deliveries, scorecard and summaries for a recorded game |
| GET | /api/matches/:id/poll?innings=1&over=0 | Anonymous counts for each prediction bucket in the selected over |
| POST | /api/matches/:id/predictions | innings 1 or 2, over 0–19, bucket 0-5, 6-10 or 11+ as a string |
| GET | /api/matches/:id/predictions | Caller’s latest 50 picks |
| GET | /api/matches/:id/leaderboard | Top 50 and the caller if outside the top 50 |
| POST, GET | /api/matches/:id/chat | Post text of up to 400 characters or read history with limit 1–100 |
| GET | /api/matches/:id/recent | The two preceding completed games with their stored scores and deliveries |
| POST | /api/matches/:id/ask | question of up to 240 characters, optional integer game and optional lang. X-Answer-Source identifies a verified Gemini response |
| POST | /api/matches/:id/reactions | emoji chosen from 🔥 🏏 😱 |
| POST | /api/matches/:id/simulate | Admin action start, pause, reset or speed. For speed, value is an interval in ms |
| GET | /api/admin | Admin metrics, model request and fallback counters, and moderation log |
| GET | /api/push/key | Public VAPID key |
| POST, DELETE | /api/push | Browser PushSubscription or endpoint to remove |

Use `/ws?matchId=demo&since=0`. Public events include hello, ball, scoreboard, commentary, chat, poll, leaderboard, reactions, over_start, wicket, innings_summary and ping. A client may send `{"type":"auth","token":"…"}` after opening the socket to receive private prediction_result messages. The token stays out of the URL. The server checks the role from the database for each protected HTTP operation.

The first delivery of an over, even a wide, closes picks for that over. A transaction derives the game and next unstarted over under a write lock. A unique key prevents duplicate picks. A completed over or the last partial over of an innings scores only records with scored = 0. Clients retrieve history after reconnecting.

## Walkthrough answers

### 1. How a returning fan gets missed deliveries

The server subscribes the new socket to a temporary buffer before reading the sequence high-water mark. It sends all rows after the exclusive cursor through that mark in ascending batches of 256. Once the backlog is sent, the server drains the buffer, skipping any ball at or below the last sent sequence. It switches to direct delivery and sends a scoreboard with the catch-up count. A sequence gap forces another replay. Commentary is associated by sequence and can arrive later.

The browser remembers the last sequence in memory and local storage, ignores duplicates and retries with exponential backoff and jitter. It displays connection state, the catch-up count and a short recap. A fresh browser loads the current game's history first. Reconnecting through a game boundary still replays each missing sequence. The visible feed then focuses on the new game.

### 2. How grounded answers work

The server rejects common prompt-injection patterns and unsupported topics. A rule parser or schema-constrained Gemini call selects an allowed intent. Only application code chooses parameterized SQL. Ball totals, wickets and boundary counts are scoped to the current match and game, and aggregate queries stop at the snapshot sequence. Other answers use the scoreboard derived from those records. The model receives only the computed fact to rephrase at temperature zero. The server checks quantities and names in order, then compares both sentences after normalizing a small set of equivalent phrases. An altered statistic, unit, name or added claim falls back to the original fact. The same fact builder in `shared/questions.js` handles offline queries against the cached deliveries instead of SQL. Unsupported requests receive “I can only answer from this match's recorded data.”

Without a key, all features use local rules and templates. A failed or slow call also returns the deterministic version. Moderation gets two seconds, other jobs up to four. Commentary is available immediately and optional enrichment uses at most three concurrent jobs with 32 waiting. The moderator prompt and examples are in `server/prompts.js`. Local heuristics handle English, Hindi and Hinglish abuse, common disguises and repeated spam. They are a baseline and can miss subtle language. With Gemini enabled, the server sends the relevant chat text, question or cricket data to Gemini. Credentials remain server-side.

### 3. What breaks first at 100,000 fans

One Node process will run into file descriptor, memory, outbound bandwidth and CPU limits. Serialization once per event helps, but the send loop still visits every socket. Shard WebSocket gateways behind a load balancer, distribute events through Redis or NATS and batch nonessential updates. Use a per-match in-memory ball ring buffer for recent replay. Jittered reconnects, request coalescing and a CDN-cached public balls endpoint reduce replay-query stampedes. Never cache authenticated responses publicly.

SQLite serializes writes. Move persistence and scoring transactions to Postgres, partition large event tables and send historical reads to replicas. Use shared rate limits at the gateway, especially for login and questions, which are process-local here. Isolate moderation in a bounded queue and cap generation per match. Keep templates ready for model throttling and timeouts. Track delivery latency, event-loop lag, queue depth and slow-client drops. Redis pub/sub alone does not make independent SQLite files consistent.

## Test and deploy

From the project root, run the suite with a separate temporary database. Start the app in one terminal and run the two socket checks from another. Use a synchronized clock on a remote load generator. The load and reconnect scripts require the simulator to be running.

```sh
npm test
npm run build
npm run serve
```

```sh
npm run loadtest
npm run reconnect
```

Two further checks use isolated databases. The first runs an accelerated T20 through both innings and the start of the next game. The second requires REDIS_URL pointing to a test Redis server. It starts two local processes, distributes 50 sockets across them, validates ball and chat fan-out, stops the leader and checks takeover.

```sh
npm run test:traffic
npm run test:redis
```

For a single local container, use a persistent named volume. The runtime runs as the node user. Keep the admin credentials private and override the demo defaults before exposing the port beyond localhost.

```sh
docker build -t krikbuzz-live .
docker run --rm -p 127.0.0.1:3000:3000 -v krikbuzz-data:/app/data krikbuzz-live
```

For two app processes behind nginx, use the supplied Compose file and open [the proxy](http://localhost:8080). The volume remains after the containers stop.

```sh
docker compose config --quiet
docker compose up --build -d
docker compose logs --tail 30 app1 app2
docker compose down
```

### Cloud Run

The following single-instance preview assumes an active Google Cloud project, an authenticated gcloud CLI, enabled build and deployment services, and Secret Manager entries named `krikbuzz-admin` and `krikbuzz-jwt` that the service identity may read. Use a project and region you control. The service listens on the injected PORT. Keeping one instance warm with CPU available lets the simulator tick between requests and can incur charges.

Cloud Run can close WebSockets at the request timeout. The reconnect protocol handles that boundary. See [Cloud Run WebSockets](https://docs.cloud.google.com/run/docs/triggering/websockets) and the [deployment flags](https://docs.cloud.google.com/sdk/gcloud/reference/run/deploy).

The local container filesystem is ephemeral. This preview can lose scores and accounts on replacement. For durable service use a persistent local volume on a suitable single host or implement the repository against managed Postgres before scaling to multiple hosts. Avoid SQLite WAL on network filesystems. Add Redis when multiple app instances share durable storage. Do not rely on the demo password on the public internet.

```sh
gcloud run deploy krikbuzz-live --source . --region asia-south1 --allow-unauthenticated --min-instances 1 --max-instances 1 --no-cpu-throttling --timeout 3600 --set-secrets ADMIN_PASSWORD=krikbuzz-admin:latest,JWT_SECRET=krikbuzz-jwt:latest
```
