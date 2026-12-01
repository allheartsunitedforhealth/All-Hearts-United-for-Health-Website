export type PinkGameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type PinkGameMode = 'sweet_rush' | 'cozy_endless';

export type FallingItemKind =
  | 'pink_heart'
  | 'double_heart'
  | 'berry_sparkle'
  | 'grumpy_cloud';

export interface CatchResolution {
  nextScore: number;
  scoreDelta: number;
  nextStreak: number;
  nextBestStreak: number;
  slowMotionMs: number;
  feedbackText: string;
}

export const SWEET_RUSH_DURATION_SEC = 45;

export function pickFallingItemKind(roll: number): FallingItemKind {
  const r = Math.max(0, Math.min(0.9999, Number(roll) || 0));
  if (r < 0.6) return 'pink_heart';
  if (r < 0.78) return 'double_heart';
  if (r < 0.88) return 'berry_sparkle';
  return 'grumpy_cloud';
}

export function resolveBasketCatch(params: {
  kind: FallingItemKind;
  currentScore: number;
  currentStreak: number;
  bestStreak: number;
  mode: PinkGameMode;
}): CatchResolution {
  const { kind, currentScore, currentStreak, bestStreak, mode } = params;

  if (kind === 'grumpy_cloud') {
    const penalty = mode === 'sweet_rush' ? Math.min(currentScore, 2) : 0;
    return {
      nextScore: Math.max(0, currentScore - penalty),
      scoreDelta: -penalty,
      nextStreak: 0,
      nextBestStreak: bestStreak,
      slowMotionMs: 0,
      feedbackText: penalty > 0 ? 'Oops! -2' : 'Boop!',
    };
  }

  const nextStreak = currentStreak + 1;
  const nextBestStreak = Math.max(bestStreak, nextStreak);
  const streakBonus = nextStreak >= 5 && nextStreak % 5 === 0 ? 1 : 0;

  if (kind === 'double_heart') {
    const gained = 3 + streakBonus;
    return {
      nextScore: currentScore + gained,
      scoreDelta: gained,
      nextStreak,
      nextBestStreak,
      slowMotionMs: 0,
      feedbackText: streakBonus > 0 ? `+${gained} Combo!` : `+${gained}`,
    };
  }

  if (kind === 'berry_sparkle') {
    const gained = 2 + streakBonus;
    return {
      nextScore: currentScore + gained,
      scoreDelta: gained,
      nextStreak,
      nextBestStreak,
      slowMotionMs: 4500,
      feedbackText: `+${gained} Floaty!`,
    };
  }

  const gained = 1 + streakBonus;
  return {
    nextScore: currentScore + gained,
    scoreDelta: gained,
    nextStreak,
    nextBestStreak,
    slowMotionMs: 0,
    feedbackText: streakBonus > 0 ? `+${gained} Sweet!` : `+${gained}`,
  };
}

function bestScoreStorageKey(mode: PinkGameMode): string {
  return `ahu_pink_heart_game_best_${mode}`;
}

export function readPinkGameBestScore(mode: PinkGameMode): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    const raw = window.localStorage.getItem(bestScoreStorageKey(mode));
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

export function writePinkGameBestScore(mode: PinkGameMode, score: number): number {
  const clean = Math.max(0, Math.floor(Number(score) || 0));
  const current = readPinkGameBestScore(mode);
  const nextBest = Math.max(current, clean);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(bestScoreStorageKey(mode), String(nextBest));
    }
  } catch {
    // ignore storage errors
  }
  return nextBest;
}
