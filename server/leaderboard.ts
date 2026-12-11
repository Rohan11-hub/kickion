import { db } from './db';
import type { LeaderRow } from '../shared/types';

export interface LeaderboardEntry {
  gameId: string;
  username: string;
  activePlayer: string;
  score: number;
  completedAt: number;
}

/**
 * The leaderboard is read straight from the `games` table, so a finished game
 * needs no extra write. Kept as a hook for a future external leaderboard.
 */
export async function recordLeaderboardEntry(_entry: LeaderboardEntry): Promise<void> {}

/** Loads the ranked table: total points, best game and game count per player. */
export async function readLeaderboard(limit = 100): Promise<LeaderRow[]> {
  const rows = db
    .prepare(
      `SELECT u.username,
              u.active_player,
              COALESCE(SUM(g.score), 0) AS total,
              COALESCE(MAX(g.score), 0) AS best,
              COUNT(*) AS games
         FROM games g
         JOIN users u ON u.id = g.user_id
        WHERE g.status = 'completed'
        GROUP BY u.id
        ORDER BY total DESC, best DESC, u.username ASC
        LIMIT ?`,
    )
    .all(limit) as { username: string; active_player: string; total: number; best: number; games: number }[];

  return rows.map((row, index) => ({
    rank: index + 1,
    username: row.username,
    totalEarned: row.total,
    bestScore: row.best,
    gamesPlayed: row.games,
    activePlayer: row.active_player,
  }));
}
