import pg from 'pg'
import bcrypt from 'bcrypt'
import { signals } from './signals.js'
import { fixtureFor, channels, matchInfo } from '../shared/fixtures.js'
import { nextOver, points, template } from '../shared/cricket.js'
import { localSource } from '../shared/offline.js'
import { delivery, highlights, scoreboard } from './score.js'
import { fail } from './repository.js'
import { log } from './config.js'
import { journalReader } from './journal.js'

// Postgres is authoritative for hosted instances. Only the short-lived notification
// log is pruned. Every delivery remains replayable by its match sequence.
const ddl = `
CREATE TABLE IF NOT EXISTS kb_settings (key text PRIMARY KEY, value jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS kb_users (id serial PRIMARY KEY, email text NOT NULL UNIQUE, name text NOT NULL, role text NOT NULL DEFAULT 'fan', password_hash text NOT NULL);
CREATE TABLE IF NOT EXISTS kb_state (id text PRIMARY KEY, due bigint NOT NULL, snapshot jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS kb_balls (seq integer PRIMARY KEY, game integer NOT NULL, payload jsonb NOT NULL);
CREATE INDEX IF NOT EXISTS kb_ball_game ON kb_balls(game,seq);
CREATE TABLE IF NOT EXISTS kb_games (game integer PRIMARY KEY, info jsonb NOT NULL, finished boolean NOT NULL);
CREATE TABLE IF NOT EXISTS kb_picks (id serial PRIMARY KEY, match_id text DEFAULT 'demo', game integer NOT NULL, user_id integer REFERENCES kb_users, innings integer NOT NULL, "over" integer NOT NULL, bucket text NOT NULL, scored integer DEFAULT 0, points integer DEFAULT 0, runs integer, UNIQUE(game,user_id,innings,"over"));
CREATE INDEX IF NOT EXISTS kb_open ON kb_picks(game,innings,"over") WHERE scored=0;
CREATE TABLE IF NOT EXISTS kb_chat (id serial PRIMARY KEY, "userId" integer REFERENCES kb_users, name text, text text, ts double precision);
CREATE TABLE IF NOT EXISTS kb_moderation (user_id integer, reason text, ts double precision);
CREATE TABLE IF NOT EXISTS kb_events (id serial PRIMARY KEY, events jsonb NOT NULL, ts timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS kb_event_time ON kb_events(ts);
CREATE TABLE IF NOT EXISTS kb_challenges (nonce text PRIMARY KEY, expires timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS kb_budget (kind text, ts double precision);
CREATE INDEX IF NOT EXISTS kb_budget_time ON kb_budget(kind,ts);
CREATE TABLE IF NOT EXISTS kb_push (endpoint text PRIMARY KEY, payload jsonb);
`
// A serverless worker can be suspended between any two awaits. Finish each
// reservation inside one database statement so it cannot leave a lock behind.
// Volatile functions see committed reservations after acquiring their lock.
const reservations = `
CREATE OR REPLACE FUNCTION public.kb_chat_delay_v1(uid integer)
RETURNS integer LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  current_ms double precision;
  oldest double precision;
  attempts integer;
  channel text := 'chat:' || uid;
BEGIN
  PERFORM pg_advisory_xact_lock(70003,uid);
  current_ms := floor(extract(epoch FROM clock_timestamp())*1000);
  SELECT count(*),min(ts) INTO attempts,oldest FROM public.kb_budget
    WHERE kind=channel AND ts>current_ms-10000;
  IF attempts>=5 THEN
    RETURN greatest(1,ceil((oldest+10000-current_ms)/1000)::int);
  END IF;
  INSERT INTO public.kb_budget VALUES(channel,current_ms);
  RETURN 0;
END $$;
CREATE OR REPLACE FUNCTION public.kb_reserve_v3(feature text, at_ms double precision, cap integer, spacing integer)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET lock_timeout='350ms' AS $$
DECLARE
  used integer;
  recent integer;
  previous double precision;
  automatic integer;
BEGIN
  -- The old multi-request transaction could strand 70002 on a suspended
  -- connection. Keep the same durable usage history with a new statement lock.
  PERFORM pg_advisory_xact_lock(70005);
  SELECT count(*),count(*) FILTER(WHERE ts>at_ms-60000),max(ts) FILTER(WHERE kind=feature),
      count(*) FILTER(WHERE kind IN ('summary','commentary'))
    INTO used,recent,previous,automatic FROM public.kb_budget
    WHERE kind NOT LIKE 'chat:%' AND ts>at_ms-86400000;
  IF used>=cap OR recent>=6 OR
    (feature IN ('commentary','summary') AND
      (automatic>=ceil(cap/2.0) OR used>=cap-least(6,cap/4))) OR
    (feature='commentary' AND previous IS NOT NULL AND at_ms-previous<spacing)
    THEN RETURN false;
  END IF;
  INSERT INTO public.kb_budget VALUES(feature,at_ms);
  RETURN true;
END $$;`
const fresh = (id, speed, game = 1, seq = 0, fixture = fixtureFor(id, game)) => ({
  id,
  fixture,
  innings: 1,
  game,
  seq,
  teams: fixture.teams,
  startSeq: seq + 1,
  status: 'live',
  speed,
  resume_at: 0,
  summaries: [],
  scoreboard: scoreboard([], 1, fixture),
})
const boardSQL = `
 WITH attempts AS (
 SELECT *,sum(CASE WHEN points<>10 THEN 1 ELSE 0 END)
 OVER(PARTITION BY user_id ORDER BY id DESC) AS breaks
 FROM kb_picks WHERE scored=1
 ), totals AS (
 SELECT u.id "userId",u.name,sum(p.points)::int points,count(*)::int total,
 count(*) FILTER(WHERE p.points=10)::int correct,count(*) FILTER(WHERE p.breaks=0)::int streak
 FROM attempts p JOIN kb_users u ON p.user_id=u.id GROUP BY u.id
 ), ranked AS (
 SELECT row_number() OVER(ORDER BY points DESC,correct DESC,"userId")::int AS rank,* FROM totals
 ) SELECT * FROM ranked WHERE rank<=50 OR "userId"=$1 ORDER BY rank`

// Each competition owns its sequence, journal, picks and chat. Only identifiers
// from the static competition catalogue enter SQL. Accounts, quotas, the pool
// and the directory of active scorecards stay shared. Legacy tables are unchanged.
export async function postgres(config, channel = 'demo', rootPool, sharedSignals) {
  if (!channels.includes(channel)) throw Error('Unknown competition')
  const gateway = sharedSignals || signals(config)
  const prefix = channel === 'demo' ? 'kb_' : 'kb_' + channel.replaceAll('-', '_') + '_'
  const scoped = (query) =>
    query
      .replace(
        /\bkb_(balls|ball_game|picks|open|chat|games|events|event_time|live_ball)\b/g,
        prefix + '$1',
      )
      .replaceAll("'demo'", "'" + channel + "'")
      .replaceAll(
        'pg_advisory_xact_lock(70004)',
        'pg_advisory_xact_lock(' + (70004 + 10 * channels.indexOf(channel)) + ')',
      )
  const sql =
    (client) =>
    async (query, ...args) =>
      (await client.query(scoped(query), args)).rows
  const pool =
    rootPool ||
    new pg.Pool({
      connectionString: config.database,
      max: 5,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 10000,
      query_timeout: 6000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 1000,
      allowExitOnIdle: true,
    })
  if (!rootPool) pool.on('error', (e) => log('postgres.pool', { code: e.code }))
  const all = sql(pool),
    one = async (...args) => (await all(...args))[0]
  async function transaction(fn) {
    const client = await pool.connect()
    try {
      await client.query(
        "BEGIN; SET LOCAL idle_in_transaction_session_timeout='5s'; SET LOCAL statement_timeout='4s'",
      )
      const result = await fn(sql(client))
      await client.query('COMMIT')
      return result
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {})
      throw e
    } finally {
      client.release()
    }
  }
  async function setting(key, make) {
    const cached = await one('SELECT value FROM kb_settings WHERE key=$1', key)
    if (cached) return cached.value
    const value = make()
    if (value == null) return null
    return (
      await one(
        'INSERT INTO kb_settings VALUES ($1,$2) ON CONFLICT(key) DO UPDATE SET value=kb_settings.value RETURNING value',
        key,
        JSON.stringify(value),
      )
    ).value
  }
  const register = async (email, name, hash, role = 'fan') => {
    const user = await one(
      'INSERT INTO kb_users(email,name,password_hash,role) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id,email,name,role',
      email,
      name,
      hash,
      role,
    )
    if (!user) fail(409, 'Email is already registered')
    return user
  }
  const account = (email) => one('SELECT * FROM kb_users WHERE email=$1', email)
  // Serialize cold starts. Skip DDL and bcrypt on ordinary warm-up paths.
  const version = await one(`SELECT to_regclass('public.kb_balls') present,
    to_regprocedure('public.kb_reserve_v3(text,double precision,integer,integer)') slots`)
  if (!version.present || !version.slots)
    await transaction(async (q) => {
      await q('SELECT pg_advisory_xact_lock(70001)')
      if (!version.present) {
        await q(ddl)
        await q(
          'INSERT INTO kb_state VALUES ($1,0,$2) ON CONFLICT DO NOTHING',
          channel,
          fresh(channel, config.interval),
        )
      }
      if (!version.slots) await q(reservations)
    })
  if (!rootPool) {
    const admin = await account(config.adminEmail)
    if (!admin) {
      const hash = await bcrypt.hash(config.adminPassword, 10)
      await all(
        "INSERT INTO kb_users(email,name,password_hash,role) VALUES($1,'Match admin',$2,'admin') ON CONFLICT DO NOTHING",
        config.adminEmail,
        hash,
      )
    } else if (admin.role !== 'admin') throw Error('ADMIN_EMAIL belongs to a fan')
    else if (
      config.explicitAdmin &&
      !(await bcrypt.compare(config.adminPassword, admin.password_hash))
    ) {
      await all(
        'UPDATE kb_users SET password_hash=$1 WHERE id=$2',
        await bcrypt.hash(config.adminPassword, 10),
        admin.id,
      )
    }
  }
  const gameRows = async (game, q = all) =>
    (await q('SELECT payload FROM kb_balls WHERE game=$1 ORDER BY seq', game)).map((r) => r.payload)
  // One committed game per room. Concurrent writers can change the state
  // between ticks, so validate its row version inside the locked read.
  let committed
  async function scoringRows(q, match, through = match.seq, cached = committed) {
    const prior = cached?.match
    const rows = prior?.game === match.game && prior.seq <= through ? cached.rows.slice() : []
    const since = rows.at(-1)?.seq ?? match.startSeq - 1
    if (since < through) {
      const missing = await q(
        'SELECT payload FROM kb_balls WHERE game=$1 AND seq>$2 AND seq<=$3 ORDER BY seq',
        match.game,
        since,
        through,
      )
      for (const { payload } of missing) rows.push(payload)
    }
    if (rows.length !== through - match.startSeq + 1) throw Error('Incomplete scoring history')
    return rows
  }
  function updateLine(seq, text) {
    if (!committed) return
    const index = seq - committed.match.startSeq
    const row = committed.rows[index]
    if (row?.seq === seq) committed.rows[index] = { ...row, commentary: text, generated: 1 }
  }
  // Read the snapshot and journal watermark in one Postgres statement. When a
  // worker wakes after being idle it can skip events already in this snapshot.
  // Never share an unfinished read across a new journal delivery.
  let inFlight
  const connectionHead = () => {
    if (inFlight) return inFlight
    const cached = committed
    const pending = one(
      `SELECT CASE WHEN xmin::text <> $1 THEN snapshot END AS snapshot,
              (SELECT coalesce(max(id),0) FROM kb_events) AS through
       FROM kb_state WHERE id='demo'`,
      cached?.version ?? '',
    )
      .then(({ snapshot, through }) => ({ snapshot: snapshot ?? cached.match, through }))
      .finally(() => {
        if (inFlight === pending) inFlight = null
      })
    return (inFlight = pending)
  }
  const snapshot = async () => (await connectionHead()).snapshot
  // A reconnect wave often asks for the same range. Share only concurrent
  // reads of a bounded, already-committed range, never an open-ended lookup.
  const ranges = new Map()
  const history = (id, since = 0, limit = 5000) => {
    const read = () =>
      all('SELECT payload FROM kb_balls WHERE seq>$1 ORDER BY seq LIMIT $2', since, limit).then(
        (rows) => rows.map((r) => r.payload),
      )
    if (limit > 256) return read()
    const key = since + ':' + limit
    if (!ranges.has(key)) {
      const pending = read().finally(() => ranges.delete(key))
      ranges.set(key, pending)
    }
    return ranges.get(key)
  }
  const replay = async (id, game) => {
    const rows = await gameRows(game)
    if (!rows.length) fail(404, 'No deliveries in this game')
    const stored = await one('SELECT info FROM kb_games WHERE game=$1', game)
    const fixture = stored
      ? stored.info.fixture || fixtureFor(id, game)
      : matchInfo(await snapshot())
    const last = rows.at(-1),
      s = scoreboard(rows, last.innings, fixture)
    const summaries = []
    for (const innings of [1, 2]) {
      if (innings > last.innings) break
      const score = scoreboard(rows, innings, fixture)
      if (score.finished) summaries.push({ innings, highlights: highlights(score) })
    }
    return {
      id,
      game,
      fixture,
      teams: fixture.teams,
      startedAt: rows[0].ts,
      innings: last.innings,
      seq: last.seq,
      balls: rows,
      scoreboard: s,
      summaries,
    }
  }
  const leaderboard = (id, uid = 0) => all(boardSQL, uid)
  async function predict(id, uid, { innings, over, bucket }) {
    return transaction(async (q) => {
      const [{ snapshot: m }] = await q("SELECT snapshot FROM kb_state WHERE id='demo' FOR SHARE")
      const next = nextOver(m.scoreboard)
      if (!next || innings < next.innings || (innings === next.innings && over < next.over))
        fail(409, 'locked')
      if (innings !== next.innings || over !== next.over) fail(409, 'Only the next over is open')
      const [pick] = await q(
        'INSERT INTO kb_picks(game,user_id,innings,"over",bucket) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING *',
        m.game,
        uid,
        innings,
        over,
        bucket,
      )
      if (!pick) fail(409, 'Already predicted this over')
      return pick
    })
  }
  const quota = async (kind, now, cap, spacing) =>
    (await one('SELECT public.kb_reserve_v3($1,$2,$3,$4) ok', kind, now, cap, spacing)).ok
  const chatDelay = async (uid) =>
    (await one('SELECT public.kb_chat_delay_v1($1) delay', uid)).delay
  const repo = {
    setting,
    register,
    account,
    history,
    snapshot,
    connectionHead,
    replay,
    leaderboard,
    predict,
    chatDelay,
    reserveModel: quota,
    user: (uid) => one('SELECT id,name,email,role FROM kb_users WHERE id=$1', uid),
    issueChallenge: (nonce) =>
      all("INSERT INTO kb_challenges VALUES($1,now()+interval '90 seconds')", nonce),
    consumeChallenge: async (nonce) =>
      !!(await one(
        'DELETE FROM kb_challenges WHERE nonce=$1 AND expires>now() RETURNING nonce',
        nonce,
      )),
    match: snapshot,
    facts: async (m) => localSource(m.balls || (await gameRows(m.game))),
    recorded: async (id, game) =>
      !!(await one('SELECT 1 FROM kb_balls WHERE game=$1 LIMIT 1', game)),
    previousGame: async (id, before, offset) =>
      (
        await one(
          'SELECT game FROM kb_games WHERE game<$1 AND finished ORDER BY game DESC LIMIT 1 OFFSET $2',
          before,
          offset - 1,
        )
      )?.game,
    games: async (
      id,
      before,
      until = Number.MAX_SAFE_INTEGER,
      { from = 1, limit = 12, complete = null } = {},
    ) => {
      // Older deployments used long wicket names and did not persist the
      // innings. The last recorded ball also disambiguates a partial chase.
      const rows = await all(
        `SELECT g.info, (b.payload->>'innings')::int AS innings FROM kb_games g
         LEFT JOIN kb_balls b ON b.seq=(g.info->>'lastSeq')::int
         WHERE g.game<$1 AND (g.info->>'endedAt')::bigint<$2 AND g.game>=$3 AND ($4::int IS NULL OR g.finished::int=$4) ORDER BY g.game DESC LIMIT $5`,
        before,
        until,
        from,
        complete,
        limit,
      )
      return rows.map(({ info, innings }) => ({
        ...info,
        id,
        fixture: matchInfo({ ...info, id }),
        innings: info.innings ?? innings ?? (info.completed ? 2 : 1),
        mumWickets: info.mumWickets ?? info.mumbaiWickets,
        delWickets: info.delWickets ?? info.delhiWickets,
      }))
    },
    mine: (id, uid) =>
      all('SELECT * FROM kb_picks WHERE user_id=$1 ORDER BY id DESC LIMIT 50', uid),
    votes: (id, game, innings, over) =>
      all(
        'SELECT bucket,count(*)::int votes FROM kb_picks WHERE game=$1 AND innings=$2 AND "over"=$3 GROUP BY bucket',
        game,
        innings,
        over,
      ),
    chat: async (id, n) =>
      (await all('SELECT * FROM kb_chat ORDER BY id DESC LIMIT $1', n)).reverse(),
    async publishChat(id, u, text) {
      // Store the message and its ordered publication together. A retry of
      // journal delivery cannot insert another copy of the message.
      const row = await one(
        `WITH locked AS MATERIALIZED (SELECT pg_advisory_xact_lock(70004)),
         msg AS (
           INSERT INTO kb_chat("userId",name,text,ts) SELECT $1,$2,$3,$4 FROM locked RETURNING *
         ), published AS (
           INSERT INTO kb_events(events)
           SELECT jsonb_build_array(to_jsonb(msg)||'{"type":"chat"}'::jsonb) FROM msg RETURNING id
         )
         SELECT published.id, to_jsonb(msg) AS message FROM msg,published`,
        u.id,
        u.name,
        text,
        Date.now(),
      )
      wake({ id: row.id, events: [{ type: 'chat', ...row.message }] })
      return row.message
    },
    moderate: (uid, reason) =>
      all('INSERT INTO kb_moderation VALUES($1,$2,$3)', uid, reason, Date.now()),
    moderation: () =>
      all(
        'SELECT u.name,m.reason,m.ts FROM kb_moderation m JOIN kb_users u ON m.user_id=u.id ORDER BY ts DESC LIMIT 50',
      ),
    subscribe: (s) =>
      all(
        'INSERT INTO kb_push VALUES($1,$2) ON CONFLICT(endpoint) DO UPDATE SET payload=EXCLUDED.payload',
        s.endpoint,
        s,
      ),
    unsubscribe: (url) => all('DELETE FROM kb_push WHERE endpoint=$1', url),
    subscriptions: async () => (await all('SELECT payload FROM kb_push')).map((r) => r.payload),
    listMatches: async () =>
      all(`SELECT id, snapshot->'fixture' fixture, snapshot->'game' game, snapshot->'seq' seq,
                  snapshot->>'status' status, snapshot->'startedAt' "startedAt",
                  jsonb_build_object('runs',s->'runs','wickets',s->'wickets','overs',s->'overs',
                    'innings',s->'innings','result',s->'result',
                    'first',CASE WHEN s->>'first' IS NOT NULL THEN
                      jsonb_build_object('runs',s#>'{first,runs}','wickets',s#>'{first,wickets}',
                                         'overs',s#>'{first,overs}') END) scoreboard
           FROM (SELECT id,snapshot,snapshot->'scoreboard' s FROM kb_state) AS matches`),
    close: () => {
      if (rootPool) return
      gateway.close()
      return pool.end()
    },
  }

  // Every instance can try to advance the match. Exactly one locks the due row.
  // A transition and its fan-out record commit together, including over settlement.
  const append = async (q, events) => {
    await q('SELECT pg_advisory_xact_lock(70004)')
    await q('INSERT INTO kb_events(events) VALUES ($1::jsonb)', JSON.stringify(events))
  }
  const write = async (q, m, due) => {
    await q("UPDATE kb_state SET snapshot=$1,due=$2 WHERE id='demo'", m, due)
  }
  const rememberGame = async (q, m, rows, finished) => {
    const info = {
      id: channel,
      fixture: matchInfo(m),
      startedAt: rows[0].ts,
      game: m.game,
      firstSeq: rows[0].seq,
      lastSeq: m.seq,
      endedAt: rows.at(-1).ts,
      mumbai: 0,
      delhi: 0,
      innings: rows.at(-1).innings,
      mumWickets: 0,
      delWickets: 0,
      boundaries: 0,
      completed: Number(finished),
    }
    for (const b of rows) {
      const t = b.innings === 1 ? 'mumbai' : 'delhi'
      info[t] += b.total_runs
      info[b.innings === 1 ? 'mumWickets' : 'delWickets'] += b.wicket
      if (b.runs_bat === 4 || b.runs_bat === 6) info.boundaries++
    }
    await q(
      'INSERT INTO kb_games VALUES ($1,$2,$3) ON CONFLICT(game) DO UPDATE SET info=EXCLUDED.info,finished=EXCLUDED.finished',
      m.game,
      info,
      finished,
    )
  }
  repo.simulate = async (id, action, value) => {
    return transaction(async (q) => {
      let [{ snapshot: m }] = await q("SELECT snapshot FROM kb_state WHERE id='demo' FOR UPDATE")
      if (action === 'reset') {
        const rows = await gameRows(m.game, q)
        if (rows.length) await rememberGame(q, m, rows, Boolean(m.scoreboard.result))
        m = fresh(channel, m.speed, m.game + 1, m.seq)
      } else if (action === 'speed') m.speed = value
      else m.status = action === 'pause' ? 'paused' : 'live'
      await write(q, m, Date.now() + m.speed)
      return m
    })
  }
  let publishing
  async function advance() {
    const result = await transaction(async (q) => {
      const cached = committed
      const [row] = await q(
        `SELECT CASE WHEN xmin::text <> $2 THEN snapshot END AS snapshot
         FROM kb_state WHERE id='demo' AND due<=$1 AND snapshot->>'status'='live' FOR UPDATE SKIP LOCKED`,
        Date.now(),
        cached?.version ?? '',
      )
      if (!row) return null
      let m = { ...(row.snapshot ?? cached.match) }
      if (m.resume_at) {
        if (m.innings === 2) m = fresh(channel, m.speed, m.game + 1, m.seq)
        else m.innings = 2
      }
      const rows = await scoringRows(q, m)
      const before =
        m.scoreboard.innings === m.innings ? m.scoreboard : scoreboard(rows, m.innings, m.fixture)
      const ball = delivery(m, before),
        line = template(ball)
      const events = []
      if (!before.currentOver.some((r) => r.over === ball.over))
        events.push({ type: 'over_start', game: m.game, innings: m.innings, over: ball.over })
      rows.push(ball)
      const score = scoreboard(rows, m.innings, m.fixture)
      m = {
        ...m,
        seq: ball.seq,
        startedAt: rows[0].ts,
        scoreboard: score,
        resume_at: score.finished ? ball.ts + m.speed : 0,
      }
      const summary = score.finished ? highlights(score) : null
      if (summary) m.summaries = [...m.summaries, { innings: m.innings, highlights: summary }]
      events.push(
        { type: 'ball', ...ball, score: [score.runs, score.wickets, score.legalBalls] },
        { type: 'commentary', seq: ball.seq, text: line },
        { type: 'scoreboard', match: m, delivery: true },
      )
      if (ball.wicket)
        events.push({
          type: 'wicket',
          seq: ball.seq,
          dismissed: ball.dismissed,
          bowler: ball.bowler,
        })
      if (score.finished || (ball.legal && ball.ball_in_over === 6)) {
        const runs = score.byOver[ball.over].runs
        const settled = await q(
          `UPDATE kb_picks SET scored=1,runs=$4,points=CASE bucket WHEN '0-5' THEN $5::int WHEN '6-10' THEN $6::int ELSE $7::int END
         WHERE game=$1 AND innings=$2 AND "over"=$3 AND scored=0 RETURNING *`,
          m.game,
          m.innings,
          ball.over,
          runs,
          ...['0-5', '6-10', '11+'].map((bucket) => points(bucket, runs)),
        )
        if (settled.length) {
          for (const p of settled) events.push({ type: 'prediction_result', ...p })
          events.push({ type: 'leaderboard', rows: await q(boardSQL, 0) })
        }
      }
      if (summary) {
        if (m.innings === 2) await rememberGame(q, m, rows, true)
        events.push({
          type: 'innings_summary',
          game: m.game,
          innings: m.innings,
          highlights: summary,
        })
      }
      // Keep the transition atomic while saving three trips to the pooler.
      // Allocate the journal ID under the same lock as non-ball publications.
      const due = ball.ts + m.speed
      const immediate = events.slice(0, events.findIndex((e) => e.type === 'ball') + 1)
      const storedBall = { ...ball, commentary: line, generated: 0 }
      const [{ id, version }] = await q(
        `WITH stored AS (
           INSERT INTO kb_balls VALUES ($1,$2,$3)
         ), updated AS (
           UPDATE kb_state SET snapshot=$4,due=$5 WHERE id='demo' RETURNING xmin::text AS version
         ), locked AS MATERIALIZED (SELECT pg_advisory_xact_lock(70004)),
         published AS (
           INSERT INTO kb_events(events) SELECT $6::jsonb FROM locked RETURNING id
         )
         SELECT id, version, pg_notify('kb_live_ball',json_build_object('id',id,'events',$7::json)::text)
         FROM published,updated`,
        m.seq,
        m.game,
        storedBall,
        m,
        due,
        JSON.stringify(events),
        JSON.stringify(immediate),
      )
      rows[rows.length - 1] = storedBall
      publishing = id
      return { ball, summary, due, batch: { id, events }, state: { match: m, rows, version } }
    })
    if (result && (!committed || result.ball.seq >= committed.match.seq)) {
      committed = result.state
      inFlight = null
    }
    return result
  }
  let cursor = 0,
    receive,
    viewers = () => false,
    stopped = false,
    enabled = false
  let timer,
    checking,
    serving = false,
    nextCheck = 0,
    early = 0
  const warn = (e) => log('shared.error', { code: e.code || e.name })
  function notified(payload) {
    if (stopped || !viewers()) return
    if (payload) {
      try {
        const batch = JSON.parse(payload)
        if (batch.id <= cursor) return
        if (batch.id === cursor + 1 && batch.id !== early) {
          inFlight = null
          for (const e of batch.events) {
            if (e.type === 'ball') e.viaNotify = true
            receive(channel, JSON.stringify(e), e, batch.id)
          }
          early = batch.id
          // The writer already holds this batch and will send it after COMMIT.
          if (batch.id === publishing) return
        }
      } catch (e) {
        warn(e)
      }
    }
    drain(true).catch(warn)
  }
  repo.viewerChange = () => gateway.watch(channel, !stopped && viewers() ? notified : null)
  function deliver(batch) {
    if (stopped || batch.id <= cursor) return
    inFlight = null
    if (batch.state && (!committed || batch.state.match.seq > committed.match.seq))
      committed = batch.state
    for (const e of batch.events) {
      if (e.type === 'commentary' && e.generated) updateLine(e.seq, e.text)
      if (batch.id === early && (e.type === 'ball' || e.type === 'over_start')) continue
      receive(channel, JSON.stringify(e), e, batch.id)
    }
    cursor = batch.id
  }
  function wake(batch) {
    gateway.wake(channel)
    // Only publish immediately after commit and only for a contiguous ID.
    // Racing journal reads skip duplicates, gaps are filled in database order.
    if (batch && batch.id === cursor + 1) deliver(batch)
    else if (viewers()) drain(true).catch(warn)
  }
  const bus = {
    async open(fn) {
      receive = fn
      cursor = (await one('SELECT coalesce(max(id),0) id FROM kb_events')).id
    },
    async publish(id, event) {
      try {
        await transaction((q) => append(q, [event]))
        wake()
      } catch (e) {
        warn(e)
      }
    },
    leads: () => serving,
    listening: gateway.listening,
    async close() {
      stopped = true
      gateway.watch(channel, null)
      clearInterval(timer)
      await checking?.catch(() => {})
    },
  }
  // The journal and state row are written in the same transaction. Transfer
  // the ball and match metadata to peer workers, then rebuild the derived
  // scoreboard locally. Non-delivery events (including admin resets) pass through.
  async function readJournal() {
    const batches = await all(
      `SELECT id,xmin::text AS version,
         (SELECT jsonb_agg(CASE WHEN e->>'type'='scoreboard' AND e->>'delivery'='true'
            THEN e #- '{match,scoreboard}' ELSE e END ORDER BY n)
          FROM jsonb_array_elements(events) WITH ORDINALITY AS items(e,n)) AS events
       FROM kb_events WHERE id>$1 ORDER BY id LIMIT 128`,
      cursor,
    )
    let cached = committed
    for (const batch of batches) {
      if (batch.id <= cursor) continue
      const card = batch.events.find((e) => e.type === 'scoreboard' && e.delivery)
      if (!card) continue
      // A delayed journal read can include our own just-committed delivery.
      if (committed?.version === batch.version && committed.match.seq === card.match.seq) {
        card.match = committed.match
        cached = committed
        continue
      }
      const match = card.match
      const { type, score, ...ball } = batch.events.find((e) => e.type === 'ball')
      const line = batch.events.find((e) => e.type === 'commentary')
      const rows = await scoringRows(all, match, match.seq - 1, cached)
      rows.push(ball)
      match.scoreboard = scoreboard(rows, match.innings, match.fixture)
      rows[rows.length - 1] = { ...ball, commentary: line.text, generated: 0 }
      cached = { match, rows, version: batch.version }
      batch.state = cached
    }
    return batches
  }
  const drain = journalReader(readJournal, deliver, () => stopped)
  const cleanup = () =>
    all(`DELETE FROM kb_events WHERE ts<now()-interval '2 minutes'`)
      .then(() => all('DELETE FROM kb_challenges WHERE expires<now()'))
      .then(() =>
        all(
          "DELETE FROM kb_budget WHERE (kind LIKE 'chat:%' AND ts<$1) OR ts<$2",
          Date.now() - 10000,
          Date.now() - 86400000,
        ),
      )
      .catch(warn)
  function simulator(ai, push, hasViewers) {
    viewers = hasViewers
    async function check() {
      if (!enabled || stopped || Date.now() < nextCheck) return
      if (checking) return checking
      checking = (async () => {
        const state = await one(
          "SELECT due::float8, snapshot->>'status' status FROM kb_state WHERE id='demo'",
        )
        nextCheck = Math.min(Date.now() + 1000, state.due)
        if (state.status !== 'live') {
          nextCheck = Date.now() + 500
          return
        }
        if (state.due > Date.now()) return
        const result = await advance()
        serving = !!result
        if (!result) {
          nextCheck = Date.now() + 150
          // A different worker owns this delivery. Recheck just after its
          // commit instead of waiting for the next periodic poll.
          setTimeout(() => {
            if (!stopped && viewers()) drain(true).catch(warn)
          }, 25).unref()
          return
        }
        const { ball, summary } = result
        nextCheck = result.due
        wake(result.batch)
        if (ball.seq % 24 === 1) cleanup()
        if (ball.wicket) push(ball)
        ai.enqueue(async () => {
          const text = await ai.commentary(ball)
          if (stopped || !text) return
          await all(
            'UPDATE kb_balls SET payload=payload || $1::jsonb WHERE seq=$2',
            { commentary: text, generated: 1 },
            ball.seq,
          )
          updateLine(ball.seq, text)
          await bus.publish(channel, { type: 'commentary', seq: ball.seq, text, generated: true })
        })
        if (summary)
          ai.enqueue(async () => {
            const revised = await ai.summary(summary)
            if (!revised || stopped) return
            await all(
              `UPDATE kb_state SET snapshot=jsonb_set(snapshot,$1::text[],$2::jsonb)
             WHERE id='demo' AND (snapshot->>'game')::int=$3`,
              ['summaries', String(ball.innings - 1), 'highlights'],
              JSON.stringify(revised),
              ball.game,
            )
            await bus.publish(channel, {
              type: 'innings_summary',
              game: ball.game,
              innings: ball.innings,
              highlights: revised,
            })
          })
      })().finally(() => {
        publishing = null
        checking = null
      })
      return checking
    }
    repo.touch = check
    let nextPoll = 0
    function loop() {
      if (stopped || !enabled || !viewers()) return
      // A stalled simulator query must not block committed balls from peers.
      if (!checking) check().catch(warn)
      // A healthy LISTEN session wakes us on each ball. Keep a short safety
      // poll for missed notifications and other events, with fast polling on loss.
      if (gateway.listening() && Date.now() < nextPoll) return
      nextPoll = Date.now() + 550
      drain().catch(warn)
    }
    return {
      schedule() {
        enabled = true
        nextCheck = 0
        if (!timer) timer = setInterval(loop, 150)
      },
      stop() {
        enabled = false
        clearInterval(timer)
      },
    }
  }
  return { repo, bus, simulator, forChannel: (id) => postgres(config, id, pool, gateway) }
}
