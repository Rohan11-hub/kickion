// Types shared between the client and the server.

import type { GoalId, RarityTier } from './catalog';

export interface PublicUser {
  id: string;
  username: string;
  email: string;
  points: number;
  activePlayer: string;
  createdAt: number;
  gamesPlayed: number;
  totalEarned: number;
  bestScore: number;
}

export interface OwnedPlayer {
  playerId: string;
  pricePaid: number;
  acquiredAt: number;
}

export interface MeResponse {
  user: PublicUser;
  owned: OwnedPlayer[];
}

/** A question as the client sees it: the answer key always stays on the server. */
export interface ClientQuestion {
  id: string;
  category: string;
  prompt: string;
  answerCount: number;
}

export type AnswerCategory = string;

export interface GameQuestionView extends ClientQuestion {
  index: number;
}

export interface AnsweredGoal {
  questionId: string;
  questionPrompt: string;
  answer: string;
  goalId: GoalId;
  goalName: string;
  points: number;
  tier: RarityTier;
  rarityLabel: string;
  /** 3-2-1 rounds that ran out of time: no goal, no points. */
  missed?: boolean;
}

export interface GameStartResponse {
  gameId: string;
  questions: GameQuestionView[];
  pointsBalance: number;
}

export interface AnswerResponse {
  accepted: boolean;
  /** Why a rejected answer was rejected. */
  verdict?: 'incorrect' | 'unrecognised';
  message?: string;
  answeredCount?: number;
  score?: number;
  lastGoal?: AnsweredGoal;
  complete?: boolean;
  summary?: GameSummary;
}

export interface GameSummary {
  gameId: string;
  score: number;
  goals: AnsweredGoal[];
  completedAt: number;
  newBalance: number;
}

/* ------------------------------ 3-2-1 mode ------------------------------ */

export interface PairClubView {
  id: string;
  name: string;
  short: string;
  country: string;
  color: string;
  crest: string;
}

export interface PairRoundView {
  index: number;
  pairId: string;
  clubA: PairClubView;
  clubB: PairClubView;
  answerCount: number;
}

export interface PairStartResponse {
  gameId: string;
  rounds: PairRoundView[];
  seconds: number;
  pointsBalance: number;
}

export interface PairAnswerResponse extends AnswerResponse {
  /** True when the round ended on the timer instead of an answer. */
  skipped?: boolean;
}

export interface RecentGame {
  gameId: string;
  score: number;
  goals: number;
  completedAt: number;
  goalsList: { goalName: string; points: number }[];
}

export interface LeaderRow {
  rank: number;
  username: string;
  totalEarned: number;
  bestScore: number;
  gamesPlayed: number;
  activePlayer: string;
}

export interface ApiError {
  error: string;
}
