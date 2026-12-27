import Database from 'better-sqlite3'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import bcrypt from 'bcryptjs'
import { fixtureFor } from '../shared/fixtures.js'
import { nextOver, points, template } from '../shared/cricket.js'
import { scoreboard, delivery, highlights } from './score.js'

export const fail = (status, message, extra = {}) => {
  throw Object.assign(new Error(message), { status, extra })
}
export function repository(config, channel = 'demo', sharedDb) {
  const path = config.dbPath
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = sharedDb || new Database(path)
  db.pragma('busy_timeout = 5000')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
  const run = (q, ...args) => db.prepare(q).run(...args)
  const one = (q, ...args) => db.prepare(q).get(...args)
  const all = (q, ...args) => db.prepare(q).all(...args)
  const atomic = (fn) => db.transaction(fn).immediate
  const setting = atomic((key, make) => {
    const v = one('SELECT value FROM settings WHERE key=?', key)
    if (v) return JSON.parse(v.value)
    const data = make()
    if (data == null) return null
    run('INSERT INTO settings VALUES(?,?)', key, JSON.stringify(data))
    return data
  })
  const user = (id) => one('SELECT id,email,name,role FROM users WHERE id=?', id)
  const account = (email) => one('SELECT * FROM users WHERE email=?', email)
  const register = (email, name, hash, role = 'fan') => {
    const inserted = run(
      'INSERT OR IGNORE INTO users(email,name,password_hash,role) VALUES(?,?,?,?)',
      email,
      name,
      hash,
      role,
    )
    if (!inserted.changes) fail(409, 'Email is already registered')
    return user(inserted.lastInsertRowid)
  }
  atomic(() => {
    if (sharedDb) return
    const admin = account(config.adminEmail)
    if (!admin)
      register(config.adminEmail, 'Match admin', bcrypt.hashSync(config.adminPassword, 10), 'admin')
    else if (admin.role !== 'admin') throw Error('ADMIN_EMAIL already belongs to a fan')
    else if (!bcrypt.compareSync(config.adminPassword, admin.password_hash))
      run(
        'UPDATE users SET password_hash=? WHERE id=?',
        bcrypt.hashSync(config.adminPassword, 10),
        admin.id,
      )
  })()
  function remember(id, game) {
    run(
      'INSERT OR IGNORE INTO fixtures VALUES (?,?,?)',
      id,
      game,
      JSON.stringify(fixtureFor(id, game)),
    )
  }
  const fixtureOf = (id, game) => {
    const row = one('SELECT fixture FROM fixtures WHERE match_id=? AND game=?', id, game)
    return row ? JSON.parse(row.fixture) : fixtureFor(id, game)
  }
  const match = (id = channel) => {
    const state = one('SELECT * FROM matches WHERE id=?', id)
    if (!state) return
    return { ...state, fixture: fixtureOf(id, state.game) }
  }
  atomic(() => {
    run('INSERT OR IGNORE INTO matches(id,speed) VALUES(?,?)', channel, config.interval)
    run('UPDATE matches SET speed=? WHERE id=?', config.interval, channel)
    remember(channel, match().game)
  })()
  const history = (id, since = 0, limit = 5000) =>
    all(
      'SELECT b.*, c.text AS commentary,EXISTS(SELECT 1 FROM model_commentary mc WHERE mc.match_id=b.match_id AND mc.seq=b.seq) AS generated FROM balls b LEFT JOIN commentary c ON c.match_id=b.match_id AND b.seq=c.seq WHERE b.match_id=? AND b.seq>? ORDER BY b.seq LIMIT ?',
      id,
      since,
      limit,
    )
  const gameBalls = (m) =>
    all('SELECT * FROM balls WHERE match_id=? AND game=? ORDER BY seq', m.id, m.game)
  const summaries = (m) =>
    all(
      'SELECT * FROM innings_summaries WHERE match_id=? AND game=? ORDER BY innings',
      m.id,
      m.game,
    ).map((h) => ({ ...h, highlights: JSON.parse(h.highlights) }))
  const snapshot = db.transaction((id = channel) => {
    const m = match(id),
      rows = gameBalls(m)
    return {
      ...m,
      teams: m.fixture.teams,
      startedAt: rows[0]?.ts,
      scoreboard: scoreboard(rows, m.innings, m.fixture),
      summaries: summaries(m),
      startSeq: rows[0]?.seq || m.seq + 1,
    }
  })
  const predict = atomic((id, uid, { innings, over, bucket }) => {
    const m = match(id),
      s = scoreboard(gameBalls(m), m.innings, m.fixture),
      next = nextOver(s)
    if (!next || innings < next.innings || (innings === next.innings && over < next.over))
      fail(409, 'locked')
    if (innings !== next.innings || over !== next.over) fail(409, 'Only the next over is open')
    const added = run(
      'INSERT OR IGNORE INTO predictions(match_id,game,user_id,innings,"over",bucket) VALUES(?,?,?,?,?,?)',
      id,
      m.game,
      uid,
      innings,
      over,
      bucket,
    )
    if (!added.changes) fail(409, 'Already predicted this over')
    return one('SELECT * FROM predictions WHERE id=?', added.lastInsertRowid)
  })
  const mine = (id, uid) =>
    all(
      'SELECT * FROM predictions WHERE match_id=? AND user_id=? ORDER BY id DESC LIMIT 50',
      id,
      uid,
    )
  function settle(m, b, runs) {
    const picks = all(
      'SELECT * FROM predictions WHERE match_id=? AND game=? AND innings=? AND "over"=? AND scored=0',
      m.id,
      m.game,
      b.innings,
      b.over,
    )
    return picks.map((p) => {
      const score = points(p.bucket, runs)
      run(
        'UPDATE predictions SET scored=1,points=?,runs=? WHERE id=? AND scored=0',
        score,
        runs,
        p.id,
      )
      return { ...p, scored: 1, points: score, runs }
    })
  }
  const leaderboard = (id, uid = 0) =>
    all(
      `
 WITH attempts AS (
 SELECT *,sum(CASE WHEN points<>10 THEN 1 ELSE 0 END)
 OVER(PARTITION BY user_id ORDER BY id DESC) AS breaks
 FROM predictions WHERE match_id=? AND scored=1
 ), totals AS (
 SELECT u.id userId,u.name,sum(p.points) points,count(*) total,sum(p.points=10) correct,sum(p.breaks=0) streak
 FROM attempts p JOIN users u ON p.user_id=u.id GROUP BY p.user_id
 ), ranked AS (
 SELECT row_number() OVER(ORDER BY points DESC,correct DESC,userId) AS rank,* FROM totals
 ) SELECT * FROM ranked WHERE rank<=50 OR userId=? ORDER BY rank`,
      id,
      uid,
    )
  const saveSummary = (m, h) =>
    run(
      'INSERT OR REPLACE INTO innings_summaries VALUES(?,?,?,?)',
      m.id,
      m.game,
      m.innings,
      JSON.stringify(h),
    )
  const comment = (id, seq, text) =>
    run('INSERT OR REPLACE INTO commentary VALUES(?,?,?)', id, seq, text)
  const modelComment = atomic((id, seq, text) => {
    comment(id, seq, text)
    run('INSERT OR IGNORE INTO model_commentary VALUES(?,?)', id, seq)
  })
  const add = db.prepare(
    `INSERT INTO balls VALUES(@seq,@match_id,@game,@innings,@over,@ball_in_over,@legal,@batter,@bowler,@runs_bat,@extras,@extra_type,@wicket,@wicket_kind,@dismissed,@total_runs,@ts)`,
  )
  const tick = atomic((random = Math.random) => {
    let m = match()
    if (m.status === 'paused' || m.resume_at > Date.now()) return
    if (m.resume_at) {
      run(
        'UPDATE matches SET game=game+?,innings=?,resume_at=0 WHERE id=?',
        +(m.innings === 2),
        3 - m.innings,
        m.id,
      )
      m = match()
      remember(m.id, m.game)
    }
    const rows = gameBalls(m),
      before = scoreboard(rows, m.innings, m.fixture)
    const b = delivery(m, before, random)
    const overStart = !before.currentOver.some((x) => x.over === b.over)
    add.run(b)
    const s = scoreboard([...rows, b], m.innings, m.fixture)
    const resume = s.finished ? b.ts + m.speed : 0
    run('UPDATE matches SET seq=?,resume_at=? WHERE id=?', b.seq, resume, m.id)
    const results =
      s.finished || (b.legal && b.ball_in_over === 6) ? settle(m, b, s.byOver[b.over].runs) : []
    const summary = s.finished ? highlights(s) : null
    if (summary) saveSummary(m, summary)
    const line = template(b)
    comment(m.id, b.seq, line)
    return {
      b,
      overStart,
      results,
      summary,
      line,
      match: {
        ...m,
        seq: b.seq,
        resume_at: resume,
        scoreboard: s,
        teams: m.fixture.teams,
        startedAt: rows[0]?.ts || b.ts,
        startSeq: rows[0]?.seq || b.seq,
        summaries: summaries(m),
      },
    }
  })
  const simulate = atomic((id, action, value) => {
    if (action === 'speed') run('UPDATE matches SET speed=? WHERE id=?', value, id)
    else if (action === 'reset')
      run("UPDATE matches SET game=game+1,innings=1,resume_at=0,status='live' WHERE id=?", id)
    else run('UPDATE matches SET status=? WHERE id=?', action === 'pause' ? 'paused' : 'live', id)
    if (action === 'reset') remember(id, match(id).game)
    return snapshot(id)
  })
  const chat = (id, limit) =>
    all(
      'SELECT c.id,c.text,c.ts,u.name,u.id userId FROM chat_messages c JOIN users u ON c.user_id=u.id WHERE c.match_id=? ORDER BY c.id DESC LIMIT ?',
      id,
      limit,
    ).reverse()
  // A shared sliding window covers both gateways, including simultaneous moderation requests.
  const chatDelay = atomic((uid) => {
    const now = Date.now()
    run('DELETE FROM chat_attempts WHERE ts<=?', now - 10000)
    const attempts = one('SELECT count(*) n,min(ts) oldest FROM chat_attempts WHERE user_id=?', uid)
    if (attempts.n >= 5) return Math.ceil((attempts.oldest + 10000 - now) / 1000)
    run('INSERT INTO chat_attempts VALUES(?,?)', uid, now)
    return 0
  })
  function totals(m, innings, from = 0, to = 19) {
    return one(
      `SELECT count(*) deliveries,coalesce(sum(total_runs),0) runs,
     coalesce(sum(wicket),0) wickets,coalesce(sum(legal),0) legal,
     coalesce(sum(legal AND total_runs=0),0) dots,coalesce(sum(extras),0) extras,
     coalesce(sum(extra_type='wide'),0) wides,coalesce(sum(extra_type='noball'),0) noBalls,
     coalesce(sum(extra_type='bye'),0) byes,coalesce(sum(extra_type='legbye'),0) legByes,
     coalesce(sum(runs_bat=4),0) fours,coalesce(sum(runs_bat=6),0) sixes
     FROM balls WHERE match_id=? AND game=? AND seq<=? AND (?=0 OR innings=?)
     AND "over" BETWEEN ? AND ?`,
      m.id,
      m.game,
      m.seq,
      innings,
      innings,
      from,
      to,
    )
  }
  // Reserve calls before sending. The ledger is shared by replicas and survives restarts.
  const reserveModel = atomic((kind, now, cap, spacing) => {
    run('DELETE FROM model_usage WHERE ts<=?', now - 86400000)
    const day = one(
      `SELECT COUNT(*) n, SUM(ts>?) recent, MAX(CASE WHEN kind=? THEN ts END) last,
       SUM(kind IN ('commentary','summary')) automatic FROM model_usage`,
      now - 60000,
      kind,
    )
    if (day.n >= cap || day.recent >= 6) return false
    if (
      (kind === 'commentary' || kind === 'summary') &&
      (day.automatic >= Math.ceil(cap / 2) || day.n >= cap - Math.min(6, Math.floor(cap / 4)))
    )
      return false
    if (kind === 'commentary' && day.last != null && now - day.last < spacing) return false
    run('INSERT INTO model_usage(kind,ts) VALUES (?,?)', kind, now)
    return true
  })
  function sendChat(id, u, text) {
    const ts = Date.now()
    const { lastInsertRowid } = run(
      'INSERT INTO chat_messages(match_id,user_id,text,ts) VALUES(?,?,?,?)',
      id,
      u.id,
      text,
      ts,
    )
    return { id: lastInsertRowid, name: u.name, userId: u.id, text, ts }
  }
  return {
    reserveModel,
    issueChallenge(challenge) {
      run('DELETE FROM login_challenges WHERE expires<?', Date.now())
      run('INSERT INTO login_challenges VALUES(?,?)', challenge, Date.now() + 90000)
    },
    consumeChallenge(challenge) {
      return (
        run('DELETE FROM login_challenges WHERE nonce=? AND expires>?', challenge, Date.now())
          .changes === 1
      )
    },
    previousGame: (id, before, offset) =>
      one(
        'SELECT game FROM innings_summaries WHERE match_id=? AND innings=2 AND game<? ORDER BY game DESC LIMIT 1 OFFSET ?',
        id,
        before,
        offset - 1,
      )?.game,
    recorded: (id, game) =>
      !!one('SELECT 1 present FROM balls WHERE match_id=? AND game=? LIMIT 1', id, game),
    lastDelivery: () =>
      one('SELECT ts FROM balls WHERE match_id=? ORDER BY seq DESC LIMIT 1', channel)?.ts,
    games: (
      id,
      before,
      until = Number.MAX_SAFE_INTEGER,
      { from = 1, limit = 12, complete = null } = {},
    ) =>
      all(
        `SELECT game, min(ts) AS startedAt, min(seq) AS firstSeq, max(seq) AS lastSeq, max(ts) AS endedAt,
       sum(CASE WHEN innings=1 THEN total_runs ELSE 0 END) AS mumbai,
       sum(CASE WHEN innings=2 THEN total_runs ELSE 0 END) AS delhi,
       max(innings) AS innings, sum(runs_bat IN (4,6)) boundaries,
       sum(CASE WHEN innings=1 THEN wicket ELSE 0 END) AS mumWickets,
       sum(CASE WHEN innings=2 THEN wicket ELSE 0 END) AS delWickets,
       EXISTS(SELECT 1 FROM innings_summaries s WHERE s.match_id=b.match_id AND s.game=b.game AND s.innings=2) AS completed
       FROM balls b WHERE match_id=? AND game<? AND game>=? GROUP BY game HAVING max(ts)<? AND (? IS NULL OR completed=?) ORDER BY game DESC LIMIT ?`,
        id,
        before,
        from,
        until,
        complete,
        complete,
        limit,
      ).map((g) => ({ ...g, id, fixture: fixtureOf(id, g.game) })),
    replay: (id, game) =>
      db.transaction(() => {
        const rows = all(
          `SELECT b.*,c.text commentary FROM balls b LEFT JOIN commentary c
        ON c.match_id=b.match_id AND c.seq=b.seq WHERE b.match_id=? AND b.game=? ORDER BY b.seq`,
          id,
          game,
        )
        if (!rows.length) fail(404, 'No deliveries in this game')
        const fixture = fixtureOf(id, game)
        return {
          id,
          game,
          fixture,
          teams: fixture.teams,
          startedAt: rows[0].ts,
          seq: rows.at(-1).seq,
          innings: rows.at(-1).innings,
          balls: rows,
          scoreboard: scoreboard(rows, rows.at(-1).innings, fixture),
          summaries: summaries({ id, game }),
        }
      })(),
    votes: (id, game, innings, over) =>
      all(
        'SELECT bucket,count(*) votes FROM predictions WHERE match_id=? AND game=? AND innings=? AND "over"=? GROUP BY bucket',
        id,
        game,
        innings,
        over,
      ),
    user,
    account,
    register,
    match,
    history,
    snapshot,
    tick,
    predict,
    leaderboard,
    mine,
    simulate,
    chat,
    sendChat,
    setting,
    saveSummary,
    comment: modelComment,
    chatDelay,
    totals,
    lastWicket: (m, innings) =>
      one(
        'SELECT * FROM balls WHERE match_id=? AND game=? AND seq<=? AND innings=? AND wicket=1 ORDER BY seq DESC LIMIT 1',
        m.id,
        m.game,
        m.seq,
        innings,
      ),
    moderate: (uid, reason) =>
      run('INSERT INTO moderation(user_id,reason,ts) VALUES(?,?,?)', uid, reason, Date.now()),
    moderation: () =>
      all(
        'SELECT m.ts,m.reason,u.name FROM moderation m JOIN users u ON u.id=m.user_id ORDER BY m.id DESC LIMIT 50',
      ),
    subscribe: (s) =>
      run('INSERT OR REPLACE INTO subscriptions VALUES(?,?)', s.endpoint, JSON.stringify(s)),
    unsubscribe: (url) => run('DELETE FROM subscriptions WHERE endpoint=?', url),
    subscriptions: () => all('SELECT data FROM subscriptions').map((x) => JSON.parse(x.data)),
    forChannel: (id) => repository(config, id, db),
    close: () => {
      if (!sharedDb) db.close()
    },
  }
}
