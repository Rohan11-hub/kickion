-- One row per finished KICKION game. The leaderboard reads these rows.
CREATE TABLE IF NOT EXISTS leaderboard_entries (
  game_id text PRIMARY KEY,
  username text NOT NULL,
  active_player text NOT NULL,
  score integer NOT NULL CHECK (score >= 0),
  completed_at bigint NOT NULL
);

CREATE INDEX IF NOT EXISTS leaderboard_entries_username_idx
  ON leaderboard_entries (username);
