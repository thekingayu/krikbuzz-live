# Krikbuzz Live | Evaluation guide

[Home](README.md) · [System diagrams](architecture.md) · [API reference](docs/reference.md#http-and-websocket-contract) · [Test results](#measured-locally)

[Open the hosted match](https://krikbuzz-live-delta.vercel.app/live) · [Install on a device](https://krikbuzz-live-delta.vercel.app/live?install=1) · [Live checks](README.md#live-delivery-checks)

Run `npm ci && npm start` with Node 24 in the extracted project. In Windows PowerShell 5, run each command on a separate line. Open [Live](http://localhost:3000/live). The supplied source starts a fresh database. A second browser profile makes a useful second fan. The [hosted match](https://krikbuzz-live-delta.vercel.app/live) uses [shared Postgres](docs/reference.md#vercel-production). Use a fresh fan account. The public admin password works only on a local installation.

## A four-minute demo

1. Open **Live** as a guest. Follow the last six deliveries, strike, partnership, win estimate and over chart. Expand **Full scorecard** to compare the figures. A wide or no-ball adds runs without advancing the legal-ball count. The simulator sends a delivery every 2.5 seconds by default, including across innings and game changes.
2. Create a fan account. Use **Predict** to choose a range for the next over. Watch the anonymous vote breakdown. When the over ends, check your history and **Board**. The first delivery locks the over, including an opening wide. Exact, adjacent and other picks score 10, 3 and 0.
3. Send “what a hit” in **Chat**. The second fan sees it live. A message such as “buy followers here” is blocked before storage. Open **Feed**, change language and request a recap. Tap a reaction to see the shared burst.
4. Ask “Who is the top scorer?”, “How many boundaries in over 1?” or “स्कोर क्या है?” Ask “Who will win the World Cup?” to demonstrate refusal. In a supported browser, try voice dictation and read-aloud. **Listen** offers every ball, over scores or wickets and boundaries.
5. Once the app has loaded and the service worker is active, simulate network loss in the browser. Reload. The scorecard stays visible. Ask about the run rate to see a labeled answer calculated from the saved game. Restore the connection to see ordered catch-up. The test scripts check exact sequences independently.
6. Select **Replay**, filter to wickets, save a ball, switch filters and select the saved moment. Try the speed controls, archived matches and innings highlights. **Matchups** shows a batter's figures against individual bowlers. Use **Share** to save or send a PNG scorecard.
7. Open the bell to opt into wicket alerts. **Test on this device** exercises the local display path. For a real background check, allow Web Push on a supported device and wait for a wicket with the app in the background. Installation and notification support depend on browser, operating system, permission and secure context.
8. Sign in separately with the local administrator credentials in [README](README.md#run-locally). Open **Admin dashboard** for pause, speed, simulator state, fan-out metrics, AI mode, model counters and moderation reasons. Avoid pausing or resetting during timed tests.

## Demonstrating the archive

[Review all 224 deliveries from match 17](docs/match-17.csv) · [See the scoring chart](README.md#how-the-chase-ended)

Open History, select an earlier game and follow its Analytics, Players and Ask links. Switch innings, inspect an individual over, and compare batting leaders. Ask “Who is the highest scorer from previous to previous match?” The answer includes the game number and a link to its data. The browser check during match 19 selected match 17 and returned Ishaan Patel with 101 from 60. This answer changes as the simulator progresses. The two completed games are also cached when you visit Ask online.

## What the checks cover

| Area | Implementation and evidence |
| --- | --- |
| M1 | bcrypt hashes, signed bearer tokens, server-side role lookup and authorization. Signup cannot assign admin. See `test/contract.test.js`. |
| M2 | SQLite WAL, a persistent sequence shared across games, transactionally stored deliveries and scoring. See `test/cricket.test.js`, `test/edge.test.js` and `test/rubric.test.js`. |
| M3 | Buffered subscription, ordered replay with an exclusive cursor, deduplication, bounded socket output and retry with jitter. See `server/hub.js`, `client/live.js` and the socket scripts. |
| M4 | Atomic over validation, unique picks, one-time settlement, private results, public poll and leaderboard. Duplicate requests and lock timing have automated coverage. |
| M5 | Chat history and publication after moderation. A shared rolling 10-second limit allows five attempts per user. Abuse returns 422 and throttling returns 429 with Retry-After. |
| M6 | An immediate line for every delivery. Gemini can enrich it asynchronously. SQL and recorded scorecards supply facts. Unsupported questions are refused. Mocked-provider tests include changed statistics, moderation and timeouts. |
| M7 | Responsive phone and desktop navigation, keyboard controls, accessible names and status messages, reduced motion, dark and light themes, loading and retry views. |
| G1 | Two Node processes, shared local SQLite and Redis publication with leader election. The test stops the leader and checks continuity on the survivor. |
| G2 | Three persisted highlights per innings. Safe, optional model rewrites can replace the initial lines. Older games stay accessible from Replay. |
| Bonus | Web Push and foreground alerts, installable offline scorecard, offline questions, voice input, speech playback, bilingual listening, replay, saved balls, matchups, charts, streak badges, shareable PNGs and live reactions. |

## Measured locally

The clean installation, production build, automated suite, accelerated traffic check, Postgres and load tests used Node 24.18.0. The other samples used Node 20.20.2 before the runtime change. All socket latency values below measure receipt on local sockets from the delivery timestamp. Public network and device latencies will differ. Match length varies because the simulator randomizes deliveries.

| Check | Result |
| --- | --- |
| `npm test` | 66 tests passed across fourteen files, including [league rotation and isolation](test/fixtures.test.js), [voice, 108 commentary combinations and quota timeout recovery](test/rubric.test.js), [Vercel preview checks](test/vercel.test.js) and [delayed delivery checks](test/compact.test.js) |
| `npm run build` | Production build passed with eleven page URLs plus the root document |
| `npm run test:gemini` | Four real checks passed in one run with Gemini 3.5 Flash-Lite. Commentary 2,398 ms, grounded answer 1,027 ms, accepted chat 1,033 ms, denied chat 663 ms. The blocked message returned 422 and never appeared in storage. Separate runs saw intermittent Google 503 errors and timeouts. In these cases the local response remains available and the real API test reports a failed check. |
| `npm run loadtest` against the local server | 50 clients × 8 consecutive balls, 400 of 400 received, maximum upper bounds of 8 ms (default) and 10 ms (compact) |
| `npm run reconnect` | Ordered replay and live continuation, sequences 4484 through 4488 |
| `npm run test:traffic` | 50 clients, 12,100 deliveries, two innings and one rollover, maximum latency 22 ms, largest delivery interval 119 ms at accelerated speed |
| `npm run test:postgres` | Two app instances, 50 sockets and 500 deliveries. Maximum latency 41 ms. Half the clients negotiated compression and half used standard frames. A token issued by one instance survived a restart. Chat, picks and results reached both servers. |
| `npm run test:redis` | 25 clients per process, 500 of 500 received, maximum 8 ms. All clients saw chat. After stopping the leader, 25 surviving clients received the next sequence within 1,754 ms |
| Offline browser reload | Test server stopped at 100/5 after 9.1 overs. The saved view reopened. Offline Ask returned 10.91 runs per over and 10 sixes, matching the fixture. |
| Replay browser check | Selected a saved wicket after changing filters. Playback returned to 16/1 at 2.0 overs and focused the keyboard slider. |

The Redis run used a temporary Redis 6.0.16 server on the same computer. The Compose file specifies Redis 7. Compose configuration was checked separately. Docker Engine was unavailable for a container build or launch.

## Before a public evaluation

- Vercel production uses a shared Neon Postgres database. For a standalone SQLite deployment, keep the database on a durable volume attached to a single machine. Configure a unique admin password and JWT secret before starting. Changing the bootstrap email alone does not remove a previous admin. Keep the JWT and VAPID keys stable across restarts and replicas.
- Set `GEMINI_API_KEY` on the server to enable Gemini. Confirm the configured model is accessible and observe the admin request counters during commentary, a question and chat. Real model checks used a user-confirmed free-tier project. The portable source uses local templates, statistics and moderation rules until a key is provided. Provider availability and free-tier quotas vary. Local moderation can miss subtle abuse.
- Terminate TLS, forward WebSocket upgrades, preserve the public Host, and use the correct proxy trust settings. Keep one simulator active, disable idle suspension and expose only the web listener. Restrict Redis and database access. Configure backups and monitor disk growth as the match history accumulates.
- Visit `/api/health` and `/api/matches/demo`. Set `BASE_URL` in the test process to the HTTPS origin without a trailing slash. Run `npm run loadtest` and `npm run reconnect` from a clock-synchronized machine. The scripts derive the WebSocket URL automatically.
- Verify microphone capture, Hindi and English device voices, PWA installation and a real background wicket alert on the target device. Automated tests exercised Web Push encryption, stale-subscription cleanup and service-worker display with simulated transports. A physical phone, permission prompts and live push delivery remain device checks.

See [Walkthrough answers](README.md#walkthrough-answers) for the replay protocol, AI safeguards and the main constraints at 100,000 concurrent fans. The [architecture guide](architecture.md) traces a reconnect and the [operations guide](docs/reference.md#test-and-deploy) includes container and deployment commands.
