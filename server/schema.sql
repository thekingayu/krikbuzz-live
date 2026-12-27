CREATE TABLE IF NOT EXISTS users(
 id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'fan'
);
CREATE TABLE IF NOT EXISTS matches(
 id TEXT PRIMARY KEY, game INTEGER DEFAULT 1, innings INTEGER DEFAULT 1, seq INTEGER DEFAULT 0,
 status TEXT DEFAULT 'live', speed INTEGER NOT NULL, resume_at INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS balls(
 seq INTEGER NOT NULL, match_id TEXT REFERENCES matches(id), game INTEGER NOT NULL, innings INTEGER CHECK(innings IN (1,2)),
 "over" INTEGER NOT NULL, ball_in_over INTEGER NOT NULL, legal INTEGER NOT NULL,
 batter TEXT, bowler TEXT, runs_bat INTEGER, extras INTEGER, extra_type TEXT,
 wicket INTEGER, wicket_kind TEXT, dismissed TEXT, total_runs INTEGER, ts INTEGER, PRIMARY KEY(match_id,seq)
);
CREATE INDEX IF NOT EXISTS game_balls ON balls(match_id,game,innings,seq);
CREATE TABLE IF NOT EXISTS predictions(
 id INTEGER PRIMARY KEY, match_id TEXT REFERENCES matches(id), game INTEGER, user_id INTEGER REFERENCES users(id),
 innings INTEGER, "over" INTEGER, bucket TEXT, scored INTEGER DEFAULT 0, points INTEGER DEFAULT 0, runs INTEGER,
 UNIQUE(match_id,game,user_id,innings,"over")
);
CREATE TABLE IF NOT EXISTS chat_messages(
 id INTEGER PRIMARY KEY, match_id TEXT REFERENCES matches(id), user_id INTEGER REFERENCES users(id), text TEXT, ts INTEGER
);
CREATE INDEX IF NOT EXISTS chat_index ON chat_messages(match_id,id);
CREATE TABLE IF NOT EXISTS commentary(
 match_id TEXT, seq INTEGER, text TEXT, PRIMARY KEY(match_id,seq), FOREIGN KEY(match_id,seq) REFERENCES balls(match_id,seq)
);
CREATE TABLE IF NOT EXISTS innings_summaries(
 match_id TEXT, game INTEGER, innings INTEGER, highlights TEXT, PRIMARY KEY(match_id,game,innings)
);
CREATE TABLE IF NOT EXISTS moderation(id INTEGER PRIMARY KEY,user_id INTEGER,reason TEXT,ts INTEGER);
CREATE TABLE IF NOT EXISTS model_commentary(match_id TEXT,seq INTEGER,PRIMARY KEY(match_id,seq),FOREIGN KEY(match_id,seq) REFERENCES balls(match_id,seq));
CREATE TABLE IF NOT EXISTS model_usage(kind TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT);
CREATE TABLE IF NOT EXISTS login_challenges(nonce TEXT PRIMARY KEY,expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS subscriptions(endpoint TEXT PRIMARY KEY,data TEXT);
CREATE TABLE IF NOT EXISTS chat_attempts(user_id INTEGER, ts INTEGER);
CREATE INDEX IF NOT EXISTS chat_time ON chat_attempts(ts);
CREATE INDEX IF NOT EXISTS over_picks ON predictions(match_id,game,innings,"over",scored,bucket);
CREATE TABLE IF NOT EXISTS fixtures(
 match_id TEXT NOT NULL,game INTEGER NOT NULL,fixture TEXT NOT NULL,
 PRIMARY KEY(match_id,game)
);
