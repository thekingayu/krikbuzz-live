# Krikbuzz Live

Follow a T20 chase ball by ball, call the next over and ask who turned the game. If your connection drops, open the saved scorecard and catch up on every delivery when you return.

[**Open live match**](https://krikbuzz-live-delta.vercel.app/live) · [**Run locally**](#run-locally) · [**Four-minute demo**](EVALUATION.md#a-four-minute-demo) · [**Architecture**](architecture.md) · [**API & WebSocket reference**](docs/reference.md#http-and-websocket-contract) · [**Test results**](EVALUATION.md#measured-locally)

![Simulated match 17 after 13 overs of the chase. Mumbai scored 180 for 5. Delhi are 148 for 1 and need 33 from 42 balls.](docs/match-centre.png)

**Mumbai Mavericks vs Delhi Dynamos** is a fictional, continuous simulation. Mumbai bat first. A new ball arrives every **2.5 seconds** by default, including at innings changes. The next game starts automatically. The illustrations here use [224 recorded deliveries from game 17](docs/match-17.csv).

## Run locally

Use Node.js **24.x** and npm. One process serves the web app, REST API and WebSocket hub. SQLite initializes on first start. The default setup works without a Gemini key or Redis.

```sh
git clone https://github.com/thekingayu/krikbuzz-live.git
cd krikbuzz-live
npm install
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

The desktop header and mobile **More** menu open the same pages. Each has its own URL. Switching pages keeps the live connection and audio running.

| Open locally | What to try |
| --- | --- |
| [Live](http://localhost:3000/live) · [Feed](http://localhost:3000/feed) | Check strike, partnerships and bowling figures. Filter to sixes and fours, switch to Hinglish or listen to over totals. |
| [Analytics](http://localhost:3000/analytics) · [Players](http://localhost:3000/players) | Compare scoring phases, select an over on the runs chart and inspect a batter against each bowler. |
| [Predict](http://localhost:3000/predict) · [Board](http://localhost:3000/board) | Choose **0–5**, **6–10** or **11+**. See fan votes, points and streaks. Exact picks earn 10 points, adjacent picks earn 3. |
| [Chat](http://localhost:3000/chat) · [Ask](http://localhost:3000/ask) | Send a reaction or a moderated message. Ask “Who is the top scorer?” or “स्कोर क्या है?” and listen to the answer. |
| [History](http://localhost:3000/history) | Compare completed matches, open a past scorecard and ask about that game. Use Replay to save a favourite delivery. |
| [Admin](http://localhost:3000/admin) | Inspect socket latency, model usage and moderation reasons. Adjust the simulator with an admin account. |

**On your phone** you can install the app, save a scorecard as a PNG and opt into wicket alerts. After an online visit, the saved scorecard and common questions work offline. Voice, installation and background alerts depend on the browser, permissions and a secure context. See the [device checklist](EVALUATION.md#before-a-public-evaluation).

## How the chase ended

![Delhi reached 186 for 1 in 16.1 overs and won by nine wickets. The runs chart shows Delhi ahead of Mumbai throughout most of the chase. Ishaan Patel led all batters with 101 off 60.](docs/analytics.png)

**The highest scorer played for the losing team.** Ishaan Patel made 101 off 60 for Mumbai. Delhi's Aryan Kapoor scored 83 off 40 and finished the match with a six. Delhi needed 33 after 13 overs and scored 38 in the next 19 legal deliveries.

When game 19 was live, asking **“Who is the highest scorer from previous to previous match?”** selected game 17 and returned Patel. The app counts completed games and skips abandoned resets. A fresh installation needs two completed games for that question. Your simulation will produce different scores.

[Inspect the deliveries](docs/match-17.csv) · [How historical questions work](architecture.md#ask-the-match) · [Explore every view](docs/reference.md#pages-and-analytics)

## Architecture

```text
 React + Vite + Tailwind                Offline scorecard
       | HTTP           ^ WebSocket         in browser
       v                |
 Express API         Match hub <----- Local events or Redis
       |                                     ^
       v                                     |
 Repository <----- T20 simulator ------ after commit
       |                 |
       v                 +----> Gemini jobs and wicket alerts
 SQLite WAL
```

The server stores each delivery, commentary line and any points due in a single transaction. The live score goes out as soon as that transaction commits. Optional model updates follow separately.

**[Read architecture.md](architecture.md)** for the system diagram, a reconnect sequence, the data model, prediction locking, AI checks and the two-process Redis setup.

## Configuration

For overrides, copy [`.env.example`](.env.example) to a private `.env` beside `package.json`. Keep any existing local values. Restart after changes.

| Variables | Defaults and use |
| --- | --- |
| `PORT` · `DB_PATH` · `BALL_INTERVAL_MS` | Port 3000, SQLite at `./data/krikbuzz.db`, one ball every 2500 ms |
| `ADMIN_EMAIL` · `ADMIN_PASSWORD` · `JWT_SECRET` | Local demo account and an automatically generated signing secret |
| `GEMINI_API_KEY` · `GEMINI_MODEL` | Optional server-side Gemini calls. The configured model defaults to `gemini-3.5-flash-lite`. |
| `REDIS_URL` · `REDIS_PREFIX` | Optional cross-process events and a shared simulator lease |
| `VAPID_PUBLIC_KEY` · `VAPID_PRIVATE_KEY` | Web Push keys generated on first use unless supplied together |

### Enable Gemini

Create a key in [Google AI Studio](https://aistudio.google.com/api-keys) under a project whose billing tier you have checked. Set `GEMINI_API_KEY` locally and restart. Run `npm run test:gemini` for four real checks using synthetic inputs. This uses provider quota. Once enabled, relevant cricket details, chat text or questions may reach Google.

Every ball gets an immediate local line. To conserve quota, Gemini enriches **a sample** of deliveries. The Gemini badge identifies accepted model text. A timeout, exhausted budget or failed validation leaves the local result in place.

[All environment variables](docs/reference.md#configuration) · [Gemini setup and limits](docs/reference.md#free-tier-gemini-setup) · [Original artwork](ARTWORK.md)

## Test and deploy

**[Hosted match](https://krikbuzz-live-delta.vercel.app)** · The [Vercel function](api/runtime.js) handles the API and WebSocket upgrades. Neon Postgres persists fan accounts, the match sequence, chat, prediction settlements and signing keys across instances. The demo administrator password applies only to a local installation. [Deployment details](docs/reference.md#vercel-production)

Run these from the repository root. The latency results below are from local runs on one machine. They describe that setup and do not establish internet performance.

| Command | What it checks | Recorded result |
| --- | --- | --- |
| `npm test` | Rules, API contract, permissions, archive, UI calculations and Vercel routes | **50 passed** in 10 files |
| `npm run build` | Production build | Root and 10 page URLs |
| `npm run loadtest` | Running server, 50 clients × 8 balls | **400/400**, maximum upper bound 16 ms |
| `npm run reconnect` | Running server, interrupted connection | Ordered replay through live delivery |
| `npm run test:traffic` | Accelerated match, innings and game rollover | **11,600** deliveries, maximum 49 ms |
| `npm run test:postgres` | Two servers on a local test database, cross-instance login, restart and chat | **500/500** deliveries, maximum 100 ms |
| `npm run test:redis` | Test Redis, two processes and leader loss | **500/500**, maximum 8 ms before failover |
| `npm run test:gemini` | Commentary, answer, allowed chat and blocked chat | **4/4** in one run. Other attempts saw 503s and timeouts. |

[Detailed evidence and caveats](EVALUATION.md#measured-locally) · [Docker and Compose](docs/reference.md#containers) · [Optional deployment guide](docs/reference.md#cloud-run)

## Walkthrough answers

**How does a returning fan catch up?** The browser reconnects with its last applied `seq`. The server buffers live events first, reads the database up to a fixed sequence in ascending batches, then flushes the buffer. It drops duplicates and reconnects on a gap. [Trace a reconnect](architecture.md#reconnect-and-replay).

**How do you keep the AI from inventing stats?** Application code calculates a fact from the selected game. The model can rephrase it within strict checks on quantities, player order and meaning. A failed check returns the computed fact. Unsupported questions receive a refusal. [Follow the answer checks](architecture.md#ask-the-match).

**What breaks first at 100,000 fans?** A single gateway must visit every socket. Outbound bandwidth, event-loop delay, file descriptors and reconnect reads are the first things to measure. SQLite also serializes writes. [See the scaling plan](architecture.md#at-100000-fans).

## Contributors

<a href="https://github.com/thekingayu"><img src="https://avatars.githubusercontent.com/u/80998280?s=96&amp;v=4" width="48" height="48" align="middle" alt="@thekingayu"></a> &nbsp; [**@thekingayu**](https://github.com/thekingayu) · [View contributions](https://github.com/thekingayu/krikbuzz-live/commits/main/?author=thekingayu)

---

[Judging guide](EVALUATION.md) · [System design](architecture.md) · [API, configuration and deployment](docs/reference.md) · [Source tests](test/)
