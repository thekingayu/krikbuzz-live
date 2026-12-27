# Krikbuzz Live

[**Watch live →**](https://krikbuzz-live-delta.vercel.app/live) &nbsp; · &nbsp; [**Download app**](https://krikbuzz-live-delta.vercel.app/live?install=1) &nbsp; · &nbsp; [**Ask the match**](https://krikbuzz-live-delta.vercel.app/ask) &nbsp; · &nbsp; [**Live API health**](https://krikbuzz-live-delta.vercel.app/api/health)

Follow a T20 chase ball by ball, call the next over and ask who turned the game. If your connection drops, open the saved scorecard and catch up on every delivery when you return.

[**Run locally**](#run-locally) · [**Four-minute demo**](EVALUATION.md#a-four-minute-demo) · [**Architecture**](architecture.md) · [**Production storage**](#production-storage) · [**API & WebSocket reference**](docs/reference.md#http-and-websocket-contract) · [**Test results**](EVALUATION.md#measured-locally)

![The Matches page showing six simulations with their scores, venues, playing XIs and links to the match centre](docs/competitions.png)

## Follow a competition

[**All matches**](https://krikbuzz-live-delta.vercel.app/matches) · [World Cup](https://krikbuzz-live-delta.vercel.app/live?match=world-cup) · [IPL](https://krikbuzz-live-delta.vercel.app/live?match=ipl) · [BBL](https://krikbuzz-live-delta.vercel.app/live?match=bbl) · [International T20](https://krikbuzz-live-delta.vercel.app/live?match=t20i) · [Asia Cup](https://krikbuzz-live-delta.vercel.app/live?match=asia-cup) · [Classic](https://krikbuzz-live-delta.vercel.app/live?match=demo)

The five new simulations cover **173 pairings** across 10 national teams, 10 IPL clubs and 8 Big Bash teams. Open **Playing XIs** for the batting order, captain and keeper. Representative XIs use [historical squad lists](docs/squads.md) from 2024 and 2024–25. The draw, roles and scores are simulated. The World Cup opens by default.

[Match history](https://krikbuzz-live-delta.vercel.app/history) groups matches by local finish date. Select a competition to see the standings, switch seasons and reopen a game with its original players and venue. Scores, replay, chat and predictions stay separate between competitions. One sign-in works across all six.

The active simulation delivers a ball every **2.5 seconds** by default. Hosted streams can sleep without viewers and resume from stored state. [Classic](https://krikbuzz-live-delta.vercel.app/live?match=demo) preserves the original `demo` contract and fictional Mumbai Mavericks vs Delhi Dynamos. The [sample match centre](docs/match-centre.png) and chase analysis use [224 recorded deliveries from Classic game 17](docs/match-17.csv).

### Six-stream benchmark · 27 December 2026

[Release before this follow-up](https://github.com/thekingayu/krikbuzz-live/tree/548991a22acf7ca894939fbacaa42558c30581e5) · [Concurrent benchmark](scripts/leagues-load.js) · [Listener tests](test/signals.test.js)

Six competitions now share one PostgreSQL notification session per active gateway. Identical concurrent replay reads share one query per room and range. The isolated Postgres run received **2,400 of 2,400** updates under one second across 300 simultaneous connections, with a 140 ms maximum upper bound. This is a local result.

Run `node scripts/leagues-load.js` against a running local server, or set `BASE_URL` to a deployment you control. Set `COMPACT=1` for the browser’s compact stream. The test waits for all 300 replay acknowledgements and then measures eight consecutive balls per room. It reports setup retries, gaps, server dispatch time and conservative end-to-end bounds. A dropped measured connection, missing ball, sequence error, simulator gap over three seconds or receipt at or above one second fails the run.

## Download the app

<a href="https://krikbuzz-live-delta.vercel.app/live?install=1"><img align="right" src="client/public/install-qr.png" width="123" height="123" alt="Scan to install Krikbuzz Live"></a>

Open [**krikbuzz-live-delta.vercel.app/live**](https://krikbuzz-live-delta.vercel.app/live) or scan the QR code. Choose **Download app** in the footer, preferences or mobile **More** menu. Krikbuzz is an installable web app. No app store account is required.

- **Android** — Use **Install Krikbuzz Live** when offered, or open Chrome’s menu and select Install or Add to Home screen.
- **iPhone and iPad** — In Safari, tap **Share → Add to Home Screen**, enable **Open as Web App** if shown, then tap **Add**.
- **Windows, ChromeOS and Linux** — Use the install icon in Chrome or Edge.
- **macOS** — Use **File → Add to Dock** in Safari or the browser install icon in Chrome.

If installation is unavailable, bookmark the page. The last saved scorecard and common questions work offline after the first successful online visit. Live scores, public chat and new predictions need connectivity.

## Run locally

Use Node.js **24.x** and npm. One process serves the web app, REST API and WebSocket hub. SQLite initializes on first start. The default setup works without a Gemini key or Redis.

```sh
git clone https://github.com/thekingayu/krikbuzz-live.git
cd krikbuzz-live
npm ci
npm start
```

Open [**Live**](http://localhost:3000/live) and check [API health](http://localhost:3000/api/health). These links point to your own machine. If you downloaded the ZIP, open a terminal in the extracted project and run the last two commands. Installation needs npm registry access and a compatible native SQLite binary or a local compiler. Keep development dependencies installed for the Vite build.

| Try it as | How to start |
| --- | --- |
| Guest | Watch the feed, compare players, ask a question or replay a wicket immediately. |
| Fan | Sign up with an email, name and password. Make a pick before the first delivery of the next over, then check your points. |
| Demo admin | Log in with `admin@krikbuzz.live` and `Admin@12345`. Open **Admin dashboard** from the account menu. |

> [!WARNING]
> The demo credentials are public. Use them only on a trusted local machine. Set a unique `ADMIN_PASSWORD` and a long random `JWT_SECRET` before exposing the service. Keep your `.env`, SQLite database and push keys private.

## Follow the match

The desktop header and mobile **More** menu open the same pages. Switching pages within a competition keeps the live connection and audio running. Changing competitions opens its own stream.

| Open live | What to try |
| --- | --- |
| [Live](https://krikbuzz-live-delta.vercel.app/live) · [Feed](https://krikbuzz-live-delta.vercel.app/feed) | Check strike, partnerships and bowling figures. Filter to sixes and fours, switch to Hinglish or listen to over totals. |
| [Analytics](https://krikbuzz-live-delta.vercel.app/analytics) · [Players](https://krikbuzz-live-delta.vercel.app/players) | Compare scoring phases, select an over on the runs chart and inspect a batter against each bowler. |
| [Predict](https://krikbuzz-live-delta.vercel.app/predict) · [Board](https://krikbuzz-live-delta.vercel.app/board) | Choose **0–5**, **6–10** or **11+**. See fan votes, points and streaks. Exact picks earn 10 points, adjacent picks earn 3. |
| [Chat](https://krikbuzz-live-delta.vercel.app/chat) · [Ask](https://krikbuzz-live-delta.vercel.app/ask) | Send a reaction or a moderated message. Ask “Who is the top scorer?” or “स्कोर क्या है?” and listen to the answer. |
| [History](https://krikbuzz-live-delta.vercel.app/history) | Compare completed matches, open a past scorecard and ask about that game. Use Replay to save a favourite delivery. |
| [Local admin](http://localhost:3000/admin) | Inspect socket latency, model usage and moderation reasons. Adjust the simulator with an admin account. |

**On your phone** you can install the app, save a scorecard as a PNG and opt into wicket alerts. After an online visit, the saved scorecard and common questions work offline. Voice, installation and background alerts depend on the browser, permissions and a secure context. See the [device checklist](EVALUATION.md#before-a-public-evaluation).

**Ask by voice** using the microphone on [Ask](https://krikbuzz-live-delta.vercel.app/ask), or expand **Record a question with Gemini**. Record for up to eight seconds. Choose **Discard** to keep the clip private or **Transcribe** to send it to Gemini. Check the text before tapping **Ask**. If the free allowance is exhausted, type the question instead.

**Save a scorecard** from **Live → Full scorecard → Save score as PNG**. The separate share button uses the device share menu where available.

## How the chase ended

![Delhi reached 186 for 1 in 16.1 overs and won by nine wickets. The runs chart shows Delhi ahead of Mumbai throughout most of the chase. Ishaan Patel led all batters with 101 off 60.](docs/analytics.png)

**The highest scorer played for the losing team.** Ishaan Patel made 101 off 60 for Mumbai. Delhi's Aryan Kapoor scored 83 off 40 and finished the match with a six. Delhi needed 33 after 13 overs and scored 38 in the next 19 legal deliveries.

When game 19 was live, asking **“Who is the highest scorer from previous to previous match?”** selected game 17 and returned Patel. The app counts completed games and skips abandoned resets. A fresh installation needs two completed games for that question. Your simulation will produce different scores.

[Inspect the deliveries](docs/match-17.csv) · [How historical questions work](architecture.md#ask-the-match) · [Explore every view](docs/reference.md#pages-and-analytics)

## Architecture

```mermaid
flowchart LR
  App["React web app / PWA"] <-->|HTTPS| API["Express API"]
  App <-->|WebSocket| Hub["Match hub"]
  Sim["T20 simulator"] -->|Commit ball + score + events| DB[("Neon Postgres · LIVE")]
  API <--> DB
  DB -->|Notify and recover gaps| Hub
  Sim -->|After commit| Hub
  API <-->|Questions and moderation| AI["Gemini"]
  Sim -->|Background commentary| AI
  AI -->|Validated lines| DB
  App --- Cache["Offline scorecard"]
```

Vercel serves the API and WebSockets. Each gateway shares one direct Postgres listener across all active competitions. A short event journal lets gateways catch up, and the permanent ball history lets a returning fan replay missed deliveries. The browser checks its score against the server’s totals and receives full scorecards at over boundaries and after replay. Local development uses SQLite in WAL mode. Redis is optional.

The server stores each delivery, commentary line and any points due in a single transaction. The live score goes out as soon as that transaction commits. Optional model updates follow separately.

**[Read architecture.md](architecture.md)** for the system diagram, a reconnect sequence, the data model, prediction locking, AI checks and the two-process Redis setup.

### Production storage

On **27 December 2026**, after the original Neon project reached its monthly transfer allowance, production moved to a second Neon Free project under the same account. The [live URL](https://krikbuzz-live-delta.vercel.app/live) and existing fan logins stayed the same. Vercel runs on Hobby. Each Neon Free project has a [5 GB monthly public transfer allowance](https://neon.com/docs/introduction/plans).

| Check | Result |
| --- | --- |
| Data migration | Verified **52,254 deliveries** across six competitions and **92 of 92** original account, chat and prediction records. |
| Live verification | All six streams replayed earlier balls and delivered new ones together on the repeat check. An existing fan signed in and retrieved chat, predictions and the leaderboard. |
| Local transfer test | Across 300 simulated balls, Postgres sent **98.5% fewer bytes** with one worker and **95.8% fewer** with two. Monthly usage also depends on traffic, replay and other queries. |

The original database is a recovery copy. The active project handles all new writes. [See the transfer measurements](architecture.md#reducing-database-transfer) and [how 141 overlapping deliveries were preserved](architecture.md#database-migration).

## Configuration

For overrides, copy [`.env.example`](.env.example) to a private `.env` beside `package.json`. Keep any existing local values. Restart after changes.

| Variables | Defaults and use |
| --- | --- |
| `LIVE_DATABASE_URL` · `LIVE_DATABASE_URL_UNPOOLED` | Current Vercel production binding. The pooled URL handles queries and the direct URL receives live notifications. Keep both server-side. |
| `DATABASE_URL` · `DATABASE_URL_UNPOOLED` | Standard Vercel binding for deployments without a `LIVE_` query URL. The server selects one database at startup. [Connection precedence and recovery](architecture.md#database-selection) |
| `PORT` · `DB_PATH` · `BALL_INTERVAL_MS` | Port 3000, SQLite at `./data/krikbuzz.db`, one ball every 2500 ms |
| `ADMIN_EMAIL` · `ADMIN_PASSWORD` · `JWT_SECRET` | Local demo account and an automatically generated signing secret |
| `GEMINI_API_KEY` · `GEMINI_MODEL` | Optional server-side Gemini calls. The configured model defaults to `gemini-3.5-flash-lite`. |
| `REDIS_URL` · `REDIS_PREFIX` | Optional wake-ups on Vercel. The local two-process setup also uses Redis for simulator leadership. |
| `VAPID_PUBLIC_KEY` · `VAPID_PRIVATE_KEY` | Web Push keys generated on first use unless supplied together |

### Enable Gemini

Create a key in [Google AI Studio](https://aistudio.google.com/api-keys) under a project whose billing tier you have checked. Set `GEMINI_API_KEY` locally and restart. Run `npm run test:gemini` for four real checks using synthetic inputs. This uses provider quota. Once enabled, relevant cricket details, chat text or questions may reach Google.

Every ball gets an immediate line from a [reviewed library of Gemini phrases](shared/cricket.js), filled in from that delivery’s facts. Gemini also rewrites **a sample** of deliveries live. Only a verified live rewrite receives a Gemini badge. This keeps the feed moving when the free quota runs out.

[All environment variables](docs/reference.md#configuration) · [Gemini setup and limits](docs/reference.md#free-tier-gemini-setup) · [Original artwork](ARTWORK.md)

## Live delivery checks

[Production test runs](https://github.com/thekingayu/krikbuzz-live/actions/workflows/live-check.yml) · [Load test source](scripts/loadtest.js) · [Reconnect protocol](architecture.md#reconnect-and-replay)

The [six-run production check for 96be95b](https://github.com/thekingayu/krikbuzz-live/actions/runs/51279477100) passed **2,400 of 2,400** receipts within one second. Reconnecting also returned every missed ball in order.

| Production stream | Under one second | Slowest receipt in each run, upper bound |
| --- | ---: | --- |
| Standard WebSocket | 1,200 / 1,200 | 107 ms · 98 ms · 534 ms |
| Compact WebSocket used by the app | 1,200 / 1,200 | 158 ms · 90 ms · 95 ms |

Results vary by connection. Two follow-up runs from a separate network measured **398/400** and **400/400** within the limit. During the first, the server dispatched every ball within 16 ms. To handle a delayed frame, the browser now checks for overdue balls over HTTPS while keeping the socket open. The benchmark counts WebSocket messages only.

The benchmark opens **50 WebSockets** and waits for every replay acknowledgement. It checks the same eight consecutive balls on each connection. A sequence gap, duplicate, disconnection or any delivery with a latency upper bound of **1,000 ms or more** fails the run. The clock calibration uses five round trips. Results include the median, 95th percentile and slowest receipt. The server also timestamps dispatch to distinguish database delays from transport latency. Only end-to-end time determines a pass. Internet conditions affect the measurements.

```sh
export BASE_URL=https://krikbuzz-live-delta.vercel.app
npm run loadtest
COMPACT=1 npm run loadtest
npm run reconnect
```

On PowerShell, set `$env:BASE_URL='https://krikbuzz-live-delta.vercel.app'` and use `$env:COMPACT='1'` for the compact run. The [read-only workflow](.github/workflows/live-check.yml) checks the deployed commit, runs the default and compact streams three times each and checks replay. It runs manually or on a main-branch commit marked `[verify-live]` in this public repository.

## Test and deploy

**[Hosted match](https://krikbuzz-live-delta.vercel.app)** · The [Vercel function](api/runtime.js) handles the API and WebSocket upgrades. Neon Postgres persists fan accounts, the match sequence, chat, prediction settlements and signing keys across instances. The demo administrator password applies only to a local installation. [Deployment details](docs/reference.md#vercel-production)

Run these from the repository root. The latency results below are from local runs on one machine. They describe that setup and do not establish internet performance.

| Command | What it checks | Recorded result |
| --- | --- | --- |
| `npm test` | Rules, API contract, leagues, permissions, standings, archive, voice, UI calculations and Vercel routes | **66 passed** in 14 files |
| `npm run build` | Production build | Root and 11 page URLs |
| `npm run loadtest` | Running server, 50 clients × 8 balls | **400/400**, maximum upper bounds of 8 ms (default) and 10 ms (compact) |
| `npm run reconnect` | Running server, interrupted connection | Ordered replay through live delivery |
| `npm run test:traffic` | Accelerated match, innings and game rollover | **12,100** deliveries, maximum 22 ms |
| `npm run test:postgres` | Two servers on a local test database, cross-instance login, quota limits, restart and chat | **500/500** deliveries, maximum 41 ms |
| `npm run test:redis` | Test Redis, two processes and leader loss | **500/500**, maximum 8 ms before failover |
| `npm run test:gemini` | Commentary, answer, allowed chat and blocked chat | **4/4** in one run. Other attempts saw 503s and timeouts. |

[Detailed evidence and caveats](EVALUATION.md#measured-locally) · [Docker and Compose](docs/reference.md#containers) · [Optional deployment guide](docs/reference.md#cloud-run)

## Walkthrough answers

**How does a returning fan catch up?** The browser reconnects with its last applied `seq`. The server buffers live events first, reads the database up to a fixed sequence in ascending batches, then flushes the buffer. It drops duplicates and reconnects on a gap. [Trace a reconnect](architecture.md#reconnect-and-replay).

**How do you keep the AI from inventing stats?** Application code calculates a fact from the selected game. The model can rephrase it within strict checks on quantities, player order and meaning. A failed check returns the computed fact. Unsupported questions receive a refusal. [Follow the answer checks](architecture.md#ask-the-match).

**What breaks first at 100,000 fans?** A single gateway must visit every socket. Measure outbound bandwidth, event-loop delay and file descriptors on each gateway. During a reconnect surge, track Postgres pool wait time and bytes returned by replay queries. [See the scaling plan](architecture.md#at-100000-fans).

## Contributors

<a href="https://github.com/thekingayu"><img src="https://avatars.githubusercontent.com/u/80998280?s=96&amp;v=4" width="48" height="48" align="middle" alt="@thekingayu"></a> &nbsp; [**@thekingayu**](https://github.com/thekingayu) · [View contributions](https://github.com/thekingayu/krikbuzz-live/commits/main/?author=thekingayu)

---

[Judging guide](EVALUATION.md) · [System design](architecture.md) · [API, configuration and deployment](docs/reference.md) · [Source tests](test/)
