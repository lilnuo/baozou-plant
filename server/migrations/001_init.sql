-- Production schema for SQLite / MySQL migration (compatible with repo.Store)

CREATE TABLE IF NOT EXISTS users (
    id          TEXT PRIMARY KEY,
    guest_uuid  TEXT NOT NULL UNIQUE,
    nickname    TEXT NOT NULL DEFAULT '园丁',
    created_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS player_saves (
    user_id      TEXT PRIMARY KEY,
    rev          INTEGER NOT NULL DEFAULT 0,
    payload_json TEXT NOT NULL,
    updated_at   INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS economy_ledger (
    id              TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL,
    idempotency_key TEXT NOT NULL UNIQUE,
    action          TEXT NOT NULL,
    delta_json      TEXT NOT NULL,
    response_json   TEXT NOT NULL,
    created_at      INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_ledger_user_time ON economy_ledger(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS battle_records (
    id           TEXT PRIMARY KEY,
    user_id      TEXT NOT NULL,
    stage        INTEGER NOT NULL,
    win          INTEGER NOT NULL,
    stars        INTEGER NOT NULL,
    kills        INTEGER NOT NULL,
    leaks        INTEGER NOT NULL,
    duration_sec REAL NOT NULL,
    gold_reward  INTEGER NOT NULL,
    created_at   INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_battle_user_stage ON battle_records(user_id, stage);
