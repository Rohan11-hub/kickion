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
  /** Sources and evidence from the answer check, shown after the game. */
  sources?: VerificationSource[];
  evidence?: string;
  checkedBy?: VerificationResult['checkedBy'];
  /** 3-2-1 rounds that ran out of time: no goal, no points. */
  missed?: boolean;
}

export interface GameStartResponse {
  gameId: string;
  questions: GameQuestionView[];
  pointsBalance: number;
}

/* ------------------------- answer verification ------------------------- */

/** Only CORRECT awards points. The other three leave the round open. */
export type VerificationStatus = 'CORRECT' | 'INCORRECT' | 'AMBIGUOUS' | 'UNVERIFIABLE';

export interface VerificationSource {
  title: string;
  url: string;
}

/** The structured result of checking one submitted answer. */
export interface VerificationResult {
  status: VerificationStatus;
  /** Canonical spelling of the player, entity or name. */
  canonicalName?: string;
  /** One or two sentences of supporting evidence. */
  evidence: string;
  sources: VerificationSource[];
  /** 1 = most common answer, 7 = rarest. Only set for CORRECT answers. */
  rarityRank?: RarityTier;
  goalId?: GoalId;
  goalName?: string;
  points?: number;
  /** Confidence reported by the checker, 0-1. */
  confidence?: number;
  /** How the result was produced. */
  checkedBy: 'dataset' | 'live-search' | 'search-unavailable';
  /** True when the player can simply try another answer. */
  retryable: boolean;
  /** Extra notes for the player and for debugging. */
  notes?: string;
}

export interface AnswerResponse {
  accepted: boolean;
  /** Why a rejected answer was rejected. */
  verdict?: 'incorrect' | 'unrecognised' | 'ambiguous' | 'unverifiable';
  message?: string;
  /** Structured check result. Present on every answer attempt. */
  verification?: VerificationResult;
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

export interface ClubView {
  id: string;
  name: string;
  short: string;
  country: string;
  color: string;
  crest: string;
}

export interface CountryView {
  id: string;
  name: string;
  short: string;
  flag: string;
  color: string;
}

/** One club vs country round. */
export interface RunRoundView {
  index: number;
  roundId: string;
  club: ClubView;
  country: CountryView;
  answerCount: number;
}

export interface RunStartResponse {
  gameId: string;
  round: RunRoundView;
  seconds: number;
  pointsBalance: number;
  streak: number;
  score: number;
}

export interface RunAnswerResponse {
  accepted: boolean;
  verdict?: 'incorrect' | 'ambiguous' | 'unverifiable';
  message?: string;
  verification?: VerificationResult;
  /** The scored goal, when the answer was accepted. */
  goal?: AnsweredGoal;
  score: number;
  streak: number;
  /** The next club + country after a correct answer. */
  nextRound?: RunRoundView;
  /** True when the run ended on a wrong answer or on the timer. */
  runOver: boolean;
  /** Present when this response ended the run. */
  summary?: GameSummary;
}

/* ------------------------------ Career Path mode ------------------------------ */

export interface CareerClubView {
  name: string;
  from: number;
  to: number | null;
  loan?: boolean;
}

export interface CareerRoundView {
  index: number;
  roundId: string;
  clubs: CareerClubView[];
  answerCount: number;
}

export interface CareerStartResponse {
  gameId: string;
  round: CareerRoundView;
  seconds: number;
  pointsBalance: number;
  totalRounds: number;
  streak: number;
  score: number;
}

export interface CareerGuessResponse {
  accepted: boolean;
  verdict?: 'incorrect' | 'ambiguous' | 'unverifiable';
  message?: string;
  verification?: VerificationResult;
  score: number;
  roundScore?: number;
  secondsLeft?: number;
  nextRound?: CareerRoundView;
  runOver: boolean;
  revealed?: boolean;
  revealedName?: string;
  summary?: GameSummary;
  hintsLeft?: number;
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
