# Field guide

[Home](../README.md) · [Architecture](../architecture.md) · [Judging guide](../EVALUATION.md)

[Pages](#pages-and-analytics) · [Gemini](#free-tier-gemini-setup) · [Configuration](#configuration) · [API](#http-and-websocket-contract) · [Operations](#test-and-deploy)

All localhost links assume the default port. The demo generates a fresh match history on each new database. The [example match](match-17.csv) illustrates the README and is separate from the runtime database.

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
- **Chat** requires a login to post. Shared database timestamps limit a fan to 5 attempts per rolling 10 seconds. The admin log contains reasons, names and timestamps, without blocked message bodies.
- **Ask** supports questions such as “Who is the top scorer?”, “How many boundaries in over 3?”, “What was the powerplay score?” and “What is the required rate?”. The default scope is the current innings. Ask for both innings for combined counts. Voice input depends on browser support and may require connectivity. The language selector controls dictation and read-aloud voices. Try “स्कोर क्या है?” or “सबसे ज्यादा रन किसने बनाए?” for Hindi responses. Common questions also work offline against the saved scorecard. Other Hindi requests may use an English answer. Only recorded match facts are available.
- **Match insights** contains runs by over, a cumulative worm, run rates and a run distribution ring. The win estimate uses the remaining deliveries, wickets and a smoothed first-innings projection or the chase requirement. It is illustrative, with no external odds.
- **Share** opens the device share sheet for a PNG where supported, otherwise it downloads the image. Wicket notifications are opt-in from the bell. The browser may need HTTPS or localhost for notifications, installation, speech, sharing and service workers.

## Free Tier Gemini setup

This local project reads `GEMINI_API_KEY` from the server environment or a private `.env`. The repository and portable archives exclude this file. For another installation, open [Google AI Studio](https://aistudio.google.com/api-keys), select a project marked Free Tier, and store its key in the local `.env` alongside `package.json`. Use `GEMINI_MODEL=gemini-3.5-flash-lite`. Check [model pricing](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.5-flash-lite) and the [project tier](https://ai.google.dev/gemini-api/docs/billing) before using a key. Keep it out of browser code, URLs, shared files and version control.

After installing dependencies, run `npm run test:gemini` to request four real responses. The script uses an isolated in-memory match, one simulated delivery, one factual question and two synthetic messages. It verifies the returned content, HTTP status, persistence and model response counters. Local fallbacks fail the check. To retest selected cases, run `npm run test:gemini -- ask,block`. These deliberate tests use their own isolated budget and consume project quota. No real fan records are used.

The server asks Gemini to enrich a sample of deliveries. The app stores an immediate local line for every ball, including during provider outages. A Gemini badge marks accepted model answers and enriched feed lines. A missing badge means a local answer or line is shown. The admin dashboard shows call counts, timeouts and guardrail rejections. A 429 triggers a one-minute backoff. Google receives match inputs, questions or chat when enabled. Remove the key and restart for fully local processing.

On Vercel use a Production Secret named `GEMINI_API_KEY`. The browser never receives it. Keep the project on the Google Free Tier and leave billing disabled. The app also limits calls across workers to six per rolling minute and 48 per rolling day by default. A local answer remains available if the provider rejects a call.

An authenticated `POST /api/matches/demo/chat?preview=1` uses the same rate limiter and moderation checks as a post. It returns 200 for an allowed message or 422 for a rejected one without publishing or storing the test text. A model verdict includes `X-Moderation-Source: Gemini`. Look for `X-Answer-Source: Gemini` on Ask and `generated` on accepted ball commentary.

## Configuration

Copy [`.env.example`](../.env.example) to `.env` only when overriding defaults. The server validates the configuration at startup. Keep the environment, private keys, account database and WAL files out of source control. The web build uses only local assets.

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
| GEMINI_DAILY_CAP | 48 | Rolling 24-hour request cap in SQLite or shared Postgres. At most six calls per minute. The default limits background generation to 24 calls and reserves the last six calls for interactive use. |
| GEMINI_COMMENTARY_SECONDS | 150 | Minimum time between attempts to enrich commentary. The single-instance server skips automatic generation when no fans are connected |
| VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY | Generated and stored in SQLite | Set both together for stable subscriptions across databases |
| VAPID_SUBJECT | mailto: plus admin email | Contact URI for Web Push |
| BASE_URL | http://127.0.0.1:3000 | Optional test-script endpoint. The scripts also respect PORT |
| CLIENTS / BALLS | 50 / 8 | Load-test sample |
| CONNECT_INTERVAL_MS | 0 | Optional interval between socket opens on constrained networks. Timing only begins once all clients are connected. |

The admin pause state, last ball, break deadline and game survive restarts. A restart restores the configured interval. Reset creates a fresh game immediately, leaving sequence numbers and archived records intact. A pick for an over that never starts receives no points.

## HTTP and WebSocket contract

For optional voice input, `POST /api/matches/demo/voice` accepts raw `audio/wav` with the recorder’s 44-byte PCM header, mono 16-bit samples at 16 kHz and up to eight seconds of audio. It returns `{ "question": "..." }` for review. Only submit a recording after the fan has opted in. The endpoint requires Gemini quota. A 422 indicates that no transcript is available.

`GET /api/matches/demo?include=balls&since=45` returns the current scoreboard and only current-game deliveries newer than 45 through that snapshot. Use the separate balls route for replay across games.

Routes return JSON. Send `Authorization: Bearer <token>` for user actions. Login and signup return a token and the public user fields. Errors use `{"error":"message"}`. Blocked chat adds a reason. Rate limits return Retry-After in seconds. Replace `:id` with `demo`, `world-cup`, `ipl`, `bbl`, `t20i` or `asia-cup`. Use the same ID for the WebSocket and set `MATCH_ID` to exercise another competition with the load test. [Matches](http://localhost:3000/matches) shows current and upcoming fixtures. A direct link such as `/analytics?match=ipl&game=1` selects a particular game.

| Method | Route | Body or result |
| --- | --- | --- |
| GET | /api/health, /api/metrics | Health and dispatch statistics |
| GET | /api/auth/key | Public JWK and a single-use 90-second browser challenge |
| POST | /api/auth/signup | email, name, password |
| POST | /api/auth/login | email, password |
| GET | /api/auth/me | Signed-in user |
| GET | /api/matches, /api/matches/:id | Summary list or match with scoreboard |
| GET | /api/archive?competition=ipl&season=1&status=completed | Up to 12 games ordered by finish time. Omit status for all or choose partial. A season needs a competition. Continue using the last row’s endedAt as before and id as afterId. |
| GET | /api/matches/:id/standings?season=1 | Season, current season and team table ordered by points. Defaults to the current season. |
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

### Example requests

After starting the app, try these read-only examples in a terminal. On Windows PowerShell 5, use `curl.exe` for these commands.

```sh
curl -s http://localhost:3000/api/health
curl -s http://localhost:3000/api/matches/demo
curl -s "http://localhost:3000/api/matches/demo/balls?since=12"
```

For an interactive example, run this in the browser console on the local app. It prints the reply and closes the example socket after six deliveries. The app's own socket stays connected.

```js
const match = '/api/matches/demo'
const reply = await fetch(match + '/ask', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ question: 'Who is the top scorer?' })
})
console.log(await reply.json())
const { seq } = await fetch(match).then(res => res.json())
const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
const stream = new WebSocket(`${protocol}//${location.host}/ws?matchId=demo&since=${seq}`)
let count = 0
stream.onmessage = ({ data }) => {
  const event = JSON.parse(data)
  if (event.type !== 'ball') return
  console.log(event.seq, event.batter, event.total_runs)
  if (++count === 6) stream.close()
}
```

### WebSocket events

Use `/ws?matchId=demo&since=0`. A live ball includes the original timestamp `ts` and the gateway dispatch time `dispatchedAt` in Unix milliseconds. It also carries `score` with three values in order — runs, wickets and legal deliveries. Persisted replay balls can omit this summary. Append `&compact=1` to calculate between checkpoints using the shared scorer. In that mode the full card arrives after replay, at over ends and at innings changes. Local commentary comes from the delivery fields and verified AI updates still arrive separately. The default mode preserves a full card per ball.

Public events include hello, ball, scoreboard, commentary, chat, poll, leaderboard, reactions, over_start, wicket, innings_summary and ping. A client may send `{"type":"auth","token":"…"}` after opening the socket to receive private prediction_result messages. The token stays out of the URL. The server checks the role from the database for each protected HTTP operation.

### Prediction timing

The first delivery of an over, even a wide, closes picks for that over. A transaction derives the game and next unstarted over under a write lock. A unique key prevents duplicate picks. A completed over or the last partial over of an innings scores only records with scored = 0. Clients retrieve history after reconnecting.

## Test and deploy

The full [evaluation guide](../EVALUATION.md) includes measured results and device checks. From the project root, run the suite with a separate temporary database. Start the app in one terminal and run the two socket checks from another. For remote runs the load generator samples the server clock five times, bounds the time offset by the request round trips and checks the conservative latency upper bound. A slow network can widen this bound. The load and reconnect scripts require the simulator to be running.

```sh
npm test
npm run build
npm run serve
```

```sh
npm run loadtest
npm run reconnect
```

### Accelerated and two-process checks

Two further checks use isolated databases. The first runs an accelerated T20 through both innings and the start of the next game. The second requires REDIS_URL pointing to a test Redis server. It starts two local processes, distributes 50 sockets across them, validates ball and chat fan-out, stops the leader and checks takeover.

```sh
npm run test:traffic
npm run test:redis
```

### Vercel production

Import the repository root on Vercel with Fluid compute enabled. Keep the Vite framework and the commands from [vercel.json](../vercel.json). Both npm manifests select Node 24.x, a supported version for the locked `better-sqlite3` native binary. Vite builds the page documents into `dist`. Clean URLs serve routes such as `/analytics` directly.

For production, attach a Neon Postgres database to the production environment before deploying. Vercel supplies the pooled `DATABASE_URL`. When available, `DATABASE_URL_UNPOOLED` or `POSTGRES_URL_NON_POOLING` supplies a separate direct connection for one Postgres LISTEN session per gateway with active viewers. Keep those variables private. The journal still works without a dedicated connection. Co-locate the database and function region. The [function entry point](../api/runtime.js) exports an HTTP server with Express and the WebSocket upgrade listener. The [shared repository](../server/postgres.js) creates its tables on first start. It uses a shared signing secret, salted bcrypt hashes, single-use login challenges and a transactionally stored match cursor. The browser encrypts its password field before sending it over HTTPS. Contract clients can still use the documented JSON form over TLS.

Set a unique private `ADMIN_PASSWORD` to enable hosted administration. The public local password is disabled. Keep `JWT_SECRET` stable if overriding the generated secret. Configure Gemini only through server-side environment variables. A TLS Redis URL enables optional event notifications. Without Redis each active gateway still polls the committed Postgres journal.

Vercel production requires shared Postgres. An isolated non-production preview without a database uses temporary storage. [Function duration limits](https://vercel.com/docs/functions/websockets) can cause periodic reconnects. Replay uses the shared sequence. An idle function can sleep until the next request or connection. Use an always-on Node host for continuous unattended simulation.

After deployment check `/api/health` and `/api/matches/demo`. Set `BASE_URL` to the HTTPS deployment origin and run `npm run reconnect` and `npm run loadtest`. For an independent two-process test, supply `TEST_DATABASE_URL` pointing at an isolated localhost Postgres database and run `npm run test:postgres`. This test creates data and resets the simulated match in the test database.

### Containers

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

This is an optional deployment recipe. The project runs locally by default. The following single-instance preview assumes an active Google Cloud project, an authenticated gcloud CLI, enabled build and deployment services, and Secret Manager entries named `krikbuzz-admin` and `krikbuzz-jwt` that the service identity may read. Use a project and region you control. The service listens on the injected PORT. Keeping one instance warm with CPU available lets the simulator tick between requests and can incur charges.

Cloud Run can close WebSockets at the request timeout. The reconnect protocol handles that boundary. See [Cloud Run WebSockets](https://docs.cloud.google.com/run/docs/triggering/websockets) and the [deployment flags](https://docs.cloud.google.com/sdk/gcloud/reference/run/deploy).

The local container filesystem is ephemeral. This preview can lose scores and accounts on replacement. For durable service use a persistent local volume on a suitable single host or implement the repository against managed Postgres before scaling to multiple hosts. Avoid SQLite WAL on network filesystems. Add Redis when multiple app instances share durable storage. Do not rely on the demo password on the public internet.

```sh
gcloud run deploy krikbuzz-live --source . --region asia-south1 --allow-unauthenticated --min-instances 1 --max-instances 1 --no-cpu-throttling --timeout 3600 --set-secrets ADMIN_PASSWORD=krikbuzz-admin:latest,JWT_SECRET=krikbuzz-jwt:latest
```
