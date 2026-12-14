import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Eraser,
  Heart,
  Layers,
  LayoutGrid,
  Lightbulb,
  PenLine,
  RotateCcw,
  Trophy,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AppSessionUser, ArcadeGameId, GameScoreEntry } from '../types';
import {
  fetchArcadeLeaderboardScores,
  submitArcadeLeaderboardScore,
} from '../services/cardioStore';
import { PinkHeartGameSection } from './PinkHeartGameSection';

const PLAYER_NAME_STORAGE_KEY = 'ahu_arcade_player_name';

const GAME_META: Record<
  ArcadeGameId,
  { label: string; tagline: string; unit: string }
> = {
  heart_catcher: {
    label: 'Sweet Heart Catcher',
    tagline: 'Glide your ribbon basket to scoop falling pink hearts and berry slow-mo charms.',
    unit: 'hearts',
  },
  pink_sudoku: {
    label: 'Pink Heart Sudoku',
    tagline: 'Unwind with 6×6 Cozy or 9×9 Classic Sudoku featuring pencil notes and gentle hints.',
    unit: 'pts',
  },
  block_stacker: {
    label: 'Pink Block Stacker',
    tagline: 'Tap or press Space to stack gliding blush ribbons as high as you can.',
    unit: 'pts',
  },
  bubble_pop: {
    label: 'Bubble Pop',
    tagline: 'Relax for 35 seconds popping floating pink pearl bubbles for gentle combo streaks.',
    unit: 'pts',
  },
};

// =========================================================================
// MINI-GAME 2: PINK HEART SUDOKU (6x6 Cozy & 9x9 Classic)
// =========================================================================

type SudokuVariant = 6 | 9;

interface GeneratedSudoku {
  size: SudokuVariant;
  boxRows: number;
  boxCols: number;
  solution: number[][];
  givens: boolean[][];
  initialGrid: number[][];
}

function shuffleArr<T>(items: T[]): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function generateSudokuPuzzle(size: SudokuVariant): GeneratedSudoku {
  const boxRows = size === 6 ? 2 : 3;
  const boxCols = 3;

  const baseGrid: number[][] =
    size === 6
      ? [
          [1, 2, 3, 4, 5, 6],
          [4, 5, 6, 1, 2, 3],
          [2, 3, 1, 5, 6, 4],
          [5, 6, 4, 2, 3, 1],
          [3, 1, 2, 6, 4, 5],
          [6, 4, 5, 3, 1, 2],
        ]
      : Array.from({ length: 9 }, (_, r) =>
          Array.from({ length: 9 }, (__, c) => ((r % 3) * 3 + Math.floor(r / 3) + c) % 9 + 1)
        );

  const numBands = size / boxRows;
  const numStacks = size / boxCols;
  const bandOrder = shuffleArr(Array.from({ length: numBands }, (_, i) => i));
  const stackOrder = shuffleArr(Array.from({ length: numStacks }, (_, i) => i));

  const rowMap: number[] = [];
  for (const b of bandOrder) {
    const innerRows = shuffleArr(Array.from({ length: boxRows }, (_, i) => b * boxRows + i));
    rowMap.push(...innerRows);
  }
  const colMap: number[] = [];
  for (const s of stackOrder) {
    const innerCols = shuffleArr(Array.from({ length: boxCols }, (_, i) => s * boxCols + i));
    colMap.push(...innerCols);
  }

  const digitPerm = shuffleArr(Array.from({ length: size }, (_, i) => i + 1));
  const solution = rowMap.map((r) => colMap.map((c) => digitPerm[baseGrid[r][c] - 1]));

  const removeCount = size === 6 ? 18 : 42;
  const allCoords = shuffleArr(
    Array.from({ length: size * size }, (_, idx) => [Math.floor(idx / size), idx % size] as const)
  );
  const givens = solution.map((row) => row.map(() => true));
  let removed = 0;
  for (const [r, c] of allCoords) {
    if (removed >= removeCount) break;
    givens[r][c] = false;
    removed += 1;
  }

  const initialGrid = solution.map((row, r) => row.map((val, c) => (givens[r][c] ? val : 0)));
  return { size, boxRows, boxCols, solution, givens, initialGrid };
}

function playSoftSudokuTone(freq: number, enabled: boolean, duration = 0.08): void {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, duration * 1000 + 80);
  } catch {
    // Audio optional
  }
}

function formatSudokuTime(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const PinkSudokuGame: React.FC<{ onRoundComplete: (score: number) => void }> = ({
  onRoundComplete,
}) => {
  const [variant, setVariant] = useState<SudokuVariant>(6);
  const [puzzle, setPuzzle] = useState<GeneratedSudoku>(() => generateSudokuPuzzle(6));
  const [grid, setGrid] = useState<number[][]>(() => puzzle.initialGrid.map((r) => r.slice()));
  const [notes, setNotes] = useState<Record<string, number[]>>({});
  const [selected, setSelected] = useState<{ r: number; c: number } | null>({ r: 0, c: 0 });
  const [notesMode, setNotesMode] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [status, setStatus] = useState<'IDLE' | 'PLAYING' | 'COMPLETED'>('IDLE');
  const [lastScore, setLastScore] = useState(0);
  const [soundOn, setSoundOn] = useState(true);
  const [best, setBest] = useState(() => {
    try {
      return Number(localStorage.getItem('ahu_sudoku_best') || 0);
    } catch {
      return 0;
    }
  });

  const onCompleteRef = useRef(onRoundComplete);
  useEffect(() => {
    onCompleteRef.current = onRoundComplete;
  }, [onRoundComplete]);

  const startNewGame = useCallback((nextSize: SudokuVariant) => {
    const nextPuzzle = generateSudokuPuzzle(nextSize);
    setVariant(nextSize);
    setPuzzle(nextPuzzle);
    setGrid(nextPuzzle.initialGrid.map((r) => r.slice()));
    setNotes({});
    setSelected({ r: 0, c: 0 });
    setHintsUsed(0);
    setElapsedSec(0);
    setNotesMode(false);
    setStatus('PLAYING');
  }, []);

  useEffect(() => {
    if (status !== 'PLAYING') return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [status]);

  // Compute all row/column/box duplicate conflicts
  const conflictKeys = useMemo(() => {
    const conflicts = new Set<string>();
    const { size, boxRows, boxCols } = puzzle;
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        const val = grid[r]?.[c] || 0;
        if (!val) continue;
        // Row check
        for (let cc = 0; cc < size; cc += 1) {
          if (cc !== c && grid[r][cc] === val) {
            conflicts.add(`${r},${c}`);
            conflicts.add(`${r},${cc}`);
          }
        }
        // Col check
        for (let rr = 0; rr < size; rr += 1) {
          if (rr !== r && grid[rr][c] === val) {
            conflicts.add(`${r},${c}`);
            conflicts.add(`${rr},${c}`);
          }
        }
        // Box check
        const br = Math.floor(r / boxRows) * boxRows;
        const bc = Math.floor(c / boxCols) * boxCols;
        for (let rr = br; rr < br + boxRows; rr += 1) {
          for (let cc = bc; cc < bc + boxCols; cc += 1) {
            if ((rr !== r || cc !== c) && grid[rr][cc] === val) {
              conflicts.add(`${r},${c}`);
              conflicts.add(`${rr},${cc}`);
            }
          }
        }
      }
    }
    return conflicts;
  }, [grid, puzzle]);

  const filledCount = useMemo(
    () => grid.reduce((sum, row) => sum + row.filter((v) => v > 0).length, 0),
    [grid]
  );
  const totalCells = puzzle.size * puzzle.size;

  const checkForVictory = useCallback(
    (nextGrid: number[][]) => {
      const { size, boxRows, boxCols } = puzzle;
      for (let r = 0; r < size; r += 1) {
        for (let c = 0; c < size; c += 1) {
          if (!nextGrid[r]?.[c]) return;
        }
      }
      // Validate zero conflicts
      for (let r = 0; r < size; r += 1) {
        for (let c = 0; c < size; c += 1) {
          const val = nextGrid[r][c];
          for (let i = 0; i < size; i += 1) {
            if (i !== c && nextGrid[r][i] === val) return;
            if (i !== r && nextGrid[i][c] === val) return;
          }
          const br = Math.floor(r / boxRows) * boxRows;
          const bc = Math.floor(c / boxCols) * boxCols;
          for (let rr = br; rr < br + boxRows; rr += 1) {
            for (let cc = bc; cc < bc + boxCols; cc += 1) {
              if ((rr !== r || cc !== c) && nextGrid[rr][cc] === val) return;
            }
          }
        }
      }

      const base = size === 9 ? 500 : 280;
      const speedBonus = Math.max(0, (size === 9 ? 360 : 180) - elapsedSec);
      const hintPenalty = hintsUsed * 35;
      const finalScore = Math.max(100, base + speedBonus - hintPenalty);

      setLastScore(finalScore);
      setStatus('COMPLETED');
      playSoftSudokuTone(587, soundOn, 0.14);
      if (finalScore > best) {
        setBest(finalScore);
        try {
          localStorage.setItem('ahu_sudoku_best', String(finalScore));
        } catch {
          // ignore
        }
      }
      onCompleteRef.current(finalScore);
    },
    [puzzle, elapsedSec, hintsUsed, best, soundOn]
  );

  const placeDigit = useCallback(
    (digit: number) => {
      if (status !== 'PLAYING' || !selected) return;
      if (digit < 0 || digit > puzzle.size) return;
      const { r, c } = selected;
      if (puzzle.givens[r][c]) return;
      const key = `${r},${c}`;

      if (digit === 0) {
        const nextGrid = grid.map((row) => row.slice());
        nextGrid[r][c] = 0;
        setGrid(nextGrid);
        setNotes((prev) => {
          const copy = { ...prev };
          delete copy[key];
          return copy;
        });
        playSoftSudokuTone(280, soundOn, 0.05);
        return;
      }

      if (notesMode) {
        setNotes((prev) => {
          const current = prev[key] || [];
          const next = current.includes(digit)
            ? current.filter((n) => n !== digit)
            : [...current, digit].sort((a, b) => a - b);
          return { ...prev, [key]: next };
        });
        playSoftSudokuTone(420, soundOn, 0.05);
        return;
      }

      const nextGrid = grid.map((row) => row.slice());
      nextGrid[r][c] = nextGrid[r][c] === digit ? 0 : digit;
      setGrid(nextGrid);
      setNotes((prev) => {
        if (!prev[key]) return prev;
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      playSoftSudokuTone(460 + digit * 24, soundOn, 0.07);
      checkForVictory(nextGrid);
    },
    [status, selected, puzzle, grid, notesMode, soundOn, checkForVictory]
  );

  const useGentleHint = () => {
    if (status !== 'PLAYING' || hintsUsed >= 3) return;
    const candidates: Array<{ r: number; c: number }> = [];
    for (let r = 0; r < puzzle.size; r += 1) {
      for (let c = 0; c < puzzle.size; c += 1) {
        if (!puzzle.givens[r][c] && grid[r][c] !== puzzle.solution[r][c]) {
          candidates.push({ r, c });
        }
      }
    }
    if (candidates.length === 0) return;
    const pick =
      selected &&
      !puzzle.givens[selected.r][selected.c] &&
      grid[selected.r][selected.c] !== puzzle.solution[selected.r][selected.c]
        ? selected
        : candidates[Math.floor(Math.random() * candidates.length)];

    const nextGrid = grid.map((row) => row.slice());
    nextGrid[pick.r][pick.c] = puzzle.solution[pick.r][pick.c];
    setGrid(nextGrid);
    setSelected(pick);
    setHintsUsed((h) => h + 1);
    playSoftSudokuTone(523, soundOn, 0.1);
    checkForVictory(nextGrid);
  };

  useEffect(() => {
    if (status !== 'PLAYING') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (!selected) return;

      if (e.key >= '1' && e.key <= String(puzzle.size)) {
        e.preventDefault();
        placeDigit(Number(e.key));
      } else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
        e.preventDefault();
        placeDigit(0);
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        setNotesMode((prev) => !prev);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelected((s) => (s ? { r: (s.r - 1 + puzzle.size) % puzzle.size, c: s.c } : { r: 0, c: 0 }));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelected((s) => (s ? { r: (s.r + 1) % puzzle.size, c: s.c } : { r: 0, c: 0 }));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSelected((s) => (s ? { r: s.r, c: (s.c - 1 + puzzle.size) % puzzle.size } : { r: 0, c: 0 }));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSelected((s) => (s ? { r: s.r, c: (s.c + 1) % puzzle.size } : { r: 0, c: 0 }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [status, selected, puzzle.size, placeDigit]);

  const selectedVal = selected ? grid[selected.r]?.[selected.c] || 0 : 0;

  return (
    <div
      data-testid="pink-sudoku-game"
      className="bg-white border border-[#F5C6D6] rounded-2xl overflow-hidden shadow-xs"
    >
      {/* Top HUD */}
      <div className="px-4 sm:px-5 py-3 bg-[#FFF9FB] border-b border-[#F5C6D6] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3 sm:gap-4 tabular-nums">
          <span>
            Filled <strong className="font-mono text-sm text-[#B83260]">{filledCount}/{totalCells}</strong>
          </span>
          <span className="text-[#F5C6D6]">·</span>
          <span>
            Time <strong className="font-mono text-sm text-[#2D141C]">{formatSudokuTime(elapsedSec)}</strong>
          </span>
          <span className="text-[#F5C6D6]">·</span>
          <span>
            Best <strong className="font-mono text-sm text-[#2D141C]">{best}</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 6x6 Cozy vs 9x9 Classic switch */}
          <div className="inline-flex rounded-lg border border-[#F5C6D6] bg-white p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => startNewGame(6)}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                variant === 6
                  ? 'bg-[#C93262] text-white'
                  : 'text-[#6E4452] hover:text-[#2D141C]'
              }`}
            >
              6×6 Cozy
            </button>
            <button
              type="button"
              onClick={() => startNewGame(9)}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                variant === 9
                  ? 'bg-[#C93262] text-white'
                  : 'text-[#6E4452] hover:text-[#2D141C]'
              }`}
            >
              9×9 Classic
            </button>
          </div>

          <button
            type="button"
            aria-label={soundOn ? 'Mute Sudoku chimes' : 'Enable Sudoku chimes'}
            onClick={() => setSoundOn((s) => !s)}
            className="p-2 bg-white border border-[#F5C6D6] rounded-lg text-[#C93262] hover:bg-[#FFEBF2]"
          >
            {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>

          {status !== 'IDLE' && (
            <button
              type="button"
              onClick={() => startNewGame(variant)}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#F5C6D6] rounded-lg font-semibold text-[#2D141C] hover:bg-[#FFEBF2]"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#C93262]" />
              <span>New Puzzle</span>
            </button>
          )}
        </div>
      </div>

      {/* Board + Controls Area */}
      <div className="relative p-4 sm:p-6 bg-[#FFF5F8] flex flex-col items-center gap-4">
        <div
          role="grid"
          aria-label={`${variant} by ${variant} Pink Heart Sudoku board`}
          className="inline-grid border-2 border-[#B83260] rounded-xl overflow-hidden bg-white shadow-xs select-none"
          style={{
            gridTemplateColumns: `repeat(${puzzle.size}, minmax(0, 1fr))`,
          }}
        >
          {grid.map((row, r) =>
            row.map((val, c) => {
              const isGiven = puzzle.givens[r][c];
              const isSelected = selected?.r === r && selected?.c === c;
              const sameUnit =
                selected &&
                (selected.r === r ||
                  selected.c === c ||
                  (Math.floor(selected.r / puzzle.boxRows) === Math.floor(r / puzzle.boxRows) &&
                    Math.floor(selected.c / puzzle.boxCols) === Math.floor(c / puzzle.boxCols)));
              const sameValue = selectedVal > 0 && val === selectedVal;
              const hasConflict = conflictKeys.has(`${r},${c}`);
              const cellNotes = notes[`${r},${c}`] || [];
              const thickRight = (c + 1) % puzzle.boxCols === 0 && c < puzzle.size - 1;
              const thickBottom = (r + 1) % puzzle.boxRows === 0 && r < puzzle.size - 1;

              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  role="gridcell"
                  aria-label={`Row ${r + 1} Column ${c + 1}${val ? `, value ${val}` : ', empty'}${hasConflict ? ', duplicate conflict' : ''}`}
                  onClick={() => setSelected({ r, c })}
                  className={`relative flex items-center justify-center font-mono transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#801824] ${
                    variant === 6
                      ? 'w-11 h-11 sm:w-13 sm:h-13 text-lg sm:text-xl'
                      : 'w-[34px] h-[34px] sm:w-11 sm:h-11 text-sm sm:text-lg'
                  } ${thickRight ? 'border-r-2 border-r-[#B83260]' : 'border-r border-r-[#F5C6D6]'} ${
                    thickBottom ? 'border-b-2 border-b-[#B83260]' : 'border-b border-b-[#F5C6D6]'
                  } ${c === puzzle.size - 1 ? 'border-r-0' : ''} ${
                    r === puzzle.size - 1 ? 'border-b-0' : ''
                  } ${
                    hasConflict
                      ? 'bg-[#801824]/15 text-[#801824] font-bold underline decoration-[#801824]'
                      : isSelected
                        ? 'bg-[#FFE1EC] text-[#801824] ring-2 ring-inset ring-[#C93262]'
                        : sameValue
                          ? 'bg-[#FFD6E5] text-[#2D141C]'
                          : sameUnit
                            ? 'bg-[#FFF5F8] text-[#2D141C]'
                            : isGiven
                              ? 'bg-[#FFF9FB] text-[#2D141C]'
                              : 'bg-white text-[#B83260]'
                  } ${isGiven ? 'font-bold' : 'font-semibold'}`}
                >
                  {hasConflict && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0.5 right-1 text-[9px] font-sans font-bold text-[#801824]"
                    >
                      !
                    </span>
                  )}
                  {val > 0 ? (
                    <span>{val}</span>
                  ) : cellNotes.length > 0 ? (
                    <div
                      className={`grid w-full h-full p-0.5 text-[9px] leading-none text-[#6E4452] font-normal ${
                        variant === 6 ? 'grid-cols-3' : 'grid-cols-3'
                      }`}
                    >
                      {Array.from({ length: variant }, (_, idx) => idx + 1).map((n) => (
                        <span key={n} className="flex items-center justify-center">
                          {cellNotes.includes(n) ? n : ''}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </button>
              );
            })
          )}
        </div>

        {/* Digit Keypad + Cozy Helpers */}
        <div className="w-full max-w-md space-y-2.5">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {Array.from({ length: variant }, (_, idx) => idx + 1).map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => placeDigit(num)}
                className="min-w-[40px] sm:min-w-[42px] h-11 px-2 rounded-xl bg-white border border-[#F5C6D6] font-mono text-base font-bold text-[#2D141C] hover:bg-[#FFEBF2] hover:border-[#C93262] active:scale-95 transition-all"
              >
                {num}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setNotesMode((n) => !n)}
              aria-pressed={notesMode}
              className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border font-semibold transition-colors ${
                notesMode
                  ? 'bg-[#C93262] text-white border-[#C93262]'
                  : 'bg-white text-[#2D141C] border-[#F5C6D6] hover:bg-[#FFEBF2]'
              }`}
            >
              <PenLine className="w-3.5 h-3.5" />
              <span>{notesMode ? 'Notes On' : 'Pencil Notes'}</span>
            </button>

            <button
              type="button"
              onClick={() => placeDigit(0)}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg bg-white border border-[#F5C6D6] text-[#2D141C] font-semibold hover:bg-[#FFEBF2]"
            >
              <Eraser className="w-3.5 h-3.5 text-[#C93262]" />
              <span>Erase</span>
            </button>

            <button
              type="button"
              disabled={hintsUsed >= 3 || status !== 'PLAYING'}
              onClick={useGentleHint}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg bg-white border border-[#F5C6D6] text-[#2D141C] font-semibold hover:bg-[#FFEBF2] disabled:opacity-50"
            >
              <Lightbulb className="w-3.5 h-3.5 text-[#C93262]" />
              <span>Hint ({Math.max(0, 3 - hintsUsed)} left)</span>
            </button>
          </div>
        </div>

        {(status === 'IDLE' || status === 'COMPLETED') && (
          <div className="absolute inset-0 bg-[#FFF5F8]/88 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="max-w-xs w-full bg-white border border-[#F5C6D6] rounded-2xl p-5 text-center space-y-3 shadow-sm">
              <h3 className="font-serif text-2xl font-semibold text-[#2D141C]">
                {status === 'COMPLETED' ? `Solved! +${lastScore} pts` : 'Pink Heart Sudoku'}
              </h3>
              <p className="text-xs text-[#6E4452] leading-relaxed">
                {status === 'COMPLETED'
                  ? `You completed the ${variant}×${variant} board in ${formatSudokuTime(elapsedSec)} with ${hintsUsed} hint${hintsUsed === 1 ? '' : 's'}.`
                  : 'Fill every row, column, and pink-bordered box with unique digits. Choose 6×6 Cozy for a gentle break or 9×9 Classic for a full challenge.'}
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() => startNewGame(variant)}
                  className="flex-1 py-2.5 px-4 min-h-[42px] bg-[#C93262] text-white text-xs font-semibold rounded-xl hover:bg-[#A82450]"
                >
                  {status === 'COMPLETED' ? 'Play Again' : `Start ${variant}×${variant} Sudoku`}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="px-4 py-3 bg-[#FFF9FB] border-t border-[#F5C6D6] flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E4452]">
        <span>Tap a square &amp; pick a number · Press N for Pencil Notes</span>
        <span>{conflictKeys.size > 0 ? `${conflictKeys.size} conflict cell(s) marked (!)` : 'No conflicts'}</span>
      </div>
    </div>
  );
};

// =========================================================================
// MINI-GAME 3: PINK BLOCK STACKER
// =========================================================================
const STACKER_WIDTH = 540;
const STACKER_HEIGHT = 360;
const BLOCK_HEIGHT = 24;

const PinkBlockStackerGame: React.FC<{ onRoundComplete: (score: number) => void }> = ({
  onRoundComplete,
}) => {
  const [status, setStatus] = useState<'IDLE' | 'PLAYING' | 'OVER'>('IDLE');
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => {
    try {
      return Number(localStorage.getItem('ahu_stacker_best') || 0);
    } catch {
      return 0;
    }
  });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const onCompleteRef = useRef(onRoundComplete);
  useEffect(() => {
    onCompleteRef.current = onRoundComplete;
  }, [onRoundComplete]);

  const simRef = useRef<{
    blocks: Array<{ x: number; w: number; color: string }>;
    mover: { x: number; w: number; vx: number };
    score: number;
    status: 'IDLE' | 'PLAYING' | 'OVER';
  }>({
    blocks: [{ x: 160, w: 220, color: '#FB95AF' }],
    mover: { x: 40, w: 220, vx: 210 },
    score: 0,
    status: 'IDLE',
  });

  const PALETTE = ['#FB95AF', '#F78FB3', '#F47EA1', '#E24A77', '#FFD1E0'];

  const startGame = () => {
    simRef.current = {
      blocks: [{ x: 160, w: 220, color: PALETTE[0] }],
      mover: { x: 20, w: 220, vx: 195 },
      score: 0,
      status: 'PLAYING',
    };
    setScore(0);
    setStatus('PLAYING');
  };

  const dropBlock = useCallback(() => {
    const sim = simRef.current;
    if (sim.status !== 'PLAYING') return;
    const prev = sim.blocks[sim.blocks.length - 1];
    const left = Math.max(prev.x, sim.mover.x);
    const right = Math.min(prev.x + prev.w, sim.mover.x + sim.mover.w);
    const overlap = right - left;

    if (overlap <= 6) {
      sim.status = 'OVER';
      setStatus('OVER');
      if (sim.score > 0) onCompleteRef.current(sim.score);
      return;
    }

    const perfect = Math.abs(sim.mover.x - prev.x) < 6;
    const finalX = perfect ? prev.x : left;
    const finalW = perfect ? prev.w : overlap;
    const level = sim.blocks.length;
    sim.blocks.push({ x: finalX, w: finalW, color: PALETTE[level % PALETTE.length] });
    sim.score += perfect ? 15 : 10;
    setScore(sim.score);

    if (sim.score > best) {
      setBest(sim.score);
      try {
        localStorage.setItem('ahu_stacker_best', String(sim.score));
      } catch {
        // ignore
      }
    }

    const nextSpeed = Math.min(420, 195 + level * 9);
    sim.mover = {
      x: 0,
      w: finalW,
      vx: nextSpeed,
    };
  }, [best]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (simRef.current.status !== 'PLAYING') return;
      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        dropBlock();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dropBlock]);

  useEffect(() => {
    let last = performance.now();
    const render = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const sim = simRef.current;

      if (sim.status === 'PLAYING') {
        sim.mover.x += sim.mover.vx * dt;
        if (sim.mover.x <= 0) {
          sim.mover.x = 0;
          sim.mover.vx = Math.abs(sim.mover.vx);
        } else if (sim.mover.x + sim.mover.w >= STACKER_WIDTH) {
          sim.mover.x = STACKER_WIDTH - sim.mover.w;
          sim.mover.vx = -Math.abs(sim.mover.vx);
        }
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const bg = ctx.createLinearGradient(0, 0, 0, STACKER_HEIGHT);
        bg.addColorStop(0, '#FFF5F8');
        bg.addColorStop(1, '#FFE6EF');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, STACKER_WIDTH, STACKER_HEIGHT);

        const visibleCount = Math.floor((STACKER_HEIGHT - 60) / BLOCK_HEIGHT);
        const startIdx = Math.max(0, sim.blocks.length - visibleCount);
        const shown = sim.blocks.slice(startIdx);

        shown.forEach((b, i) => {
          const y = STACKER_HEIGHT - (i + 1) * BLOCK_HEIGHT - 12;
          ctx.fillStyle = b.color;
          ctx.strokeStyle = '#A82450';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(b.x, y, b.w, BLOCK_HEIGHT - 3, 6);
          ctx.fill();
          ctx.stroke();
        });

        if (sim.status === 'PLAYING') {
          const activeY = STACKER_HEIGHT - (shown.length + 1) * BLOCK_HEIGHT - 16;
          ctx.fillStyle = '#C93262';
          ctx.beginPath();
          ctx.roundRect(sim.mover.x, Math.max(20, activeY), sim.mover.w, BLOCK_HEIGHT - 3, 6);
          ctx.fill();
        }
      }

      rafRef.current = window.requestAnimationFrame(render);
    };
    rafRef.current = window.requestAnimationFrame(render);
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <div className="bg-white border border-[#F5C6D6] rounded-2xl overflow-hidden shadow-xs">
      <div className="px-4 sm:px-5 py-3 bg-[#FFF9FB] border-b border-[#F5C6D6] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-4">
          <span>
            Score <strong className="font-mono text-sm text-[#B83260]">{score}</strong>
          </span>
          <span className="text-[#F5C6D6]">·</span>
          <span>
            Best <strong className="font-mono text-sm text-[#2D141C]">{best}</strong>
          </span>
        </div>
        {status === 'PLAYING' && (
          <button
            type="button"
            onClick={dropBlock}
            className="px-4 py-1.5 bg-[#C93262] text-white text-xs font-semibold rounded-lg hover:bg-[#A82450]"
          >
            Drop Block (Space / Tap)
          </button>
        )}
      </div>

      <div className="relative bg-[#FFEBF2]">
        <canvas
          ref={canvasRef}
          width={STACKER_WIDTH}
          height={STACKER_HEIGHT}
          onPointerDown={dropBlock}
          aria-label="Pink Block Stacker canvas"
          className="w-full max-h-[360px] object-contain mx-auto block cursor-pointer touch-manipulation"
        />
        {(status === 'IDLE' || status === 'OVER') && (
          <div className="absolute inset-0 bg-[#FFF5F8]/88 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="max-w-xs w-full bg-white border border-[#F5C6D6] rounded-2xl p-5 text-center space-y-3">
              <h3 className="font-serif text-2xl font-semibold text-[#2D141C]">
                {status === 'OVER' ? `Stacked ${score} pts!` : 'Pink Block Stacker'}
              </h3>
              <p className="text-xs text-[#6E4452] leading-relaxed">
                Tap anywhere or press Spacebar when the sliding pink ribbon lines up over the tower (+10 pts, +15 for exact drops).
              </p>
              <button
                type="button"
                onClick={startGame}
                className="w-full py-2.5 px-4 bg-[#C93262] text-white text-xs font-semibold rounded-xl hover:bg-[#A82450]"
              >
                {status === 'OVER' ? 'Stack Again' : 'Start Stacking'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// =========================================================================
// MINI-GAME 4: PINK BUBBLE POP
// =========================================================================
const BUBBLE_W = 620;
const BUBBLE_H = 360;

interface PearlBubble {
  id: number;
  x: number;
  y: number;
  r: number;
  vy: number;
  points: number;
  color: string;
}

const BubblePopGame: React.FC<{ onRoundComplete: (score: number) => void }> = ({
  onRoundComplete,
}) => {
  const [status, setStatus] = useState<'IDLE' | 'PLAYING' | 'OVER'>('IDLE');
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(35);
  const [best, setBest] = useState(() => {
    try {
      return Number(localStorage.getItem('ahu_bubble_best') || 0);
    } catch {
      return 0;
    }
  });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const onCompleteRef = useRef(onRoundComplete);
  useEffect(() => {
    onCompleteRef.current = onRoundComplete;
  }, [onRoundComplete]);

  const simRef = useRef<{
    bubbles: PearlBubble[];
    nextId: number;
    spawnMs: number;
    elapsedMs: number;
    score: number;
    status: 'IDLE' | 'PLAYING' | 'OVER';
  }>({
    bubbles: [],
    nextId: 1,
    spawnMs: 250,
    elapsedMs: 0,
    score: 0,
    status: 'IDLE',
  });

  const startGame = () => {
    simRef.current = {
      bubbles: [],
      nextId: 1,
      spawnMs: 200,
      elapsedMs: 0,
      score: 0,
      status: 'PLAYING',
    };
    setScore(0);
    setTimeLeft(35);
    setStatus('PLAYING');
  };

  useEffect(() => {
    let last = performance.now();
    const tick = (now: number) => {
      const dtMs = Math.min(50, now - last);
      const dtSec = dtMs / 1000;
      last = now;
      const sim = simRef.current;

      if (sim.status === 'PLAYING') {
        sim.elapsedMs += dtMs;
        const left = Math.max(0, Math.ceil((35_000 - sim.elapsedMs) / 1000));
        setTimeLeft(left);
        if (sim.elapsedMs >= 35_000) {
          sim.status = 'OVER';
          setStatus('OVER');
          if (sim.score > 0) onCompleteRef.current(sim.score);
        } else {
          sim.spawnMs -= dtMs;
          if (sim.spawnMs <= 0) {
            const isSparkle = Math.random() < 0.22;
            const r = isSparkle ? 20 : 24 + Math.random() * 14;
            sim.bubbles.push({
              id: sim.nextId++,
              x: r + 12 + Math.random() * (BUBBLE_W - (r + 12) * 2),
              y: BUBBLE_H + r + 8,
              r,
              vy: (isSparkle ? 95 : 58) + Math.random() * 35,
              points: isSparkle ? 15 : 5,
              color: isSparkle ? '#E24A77' : Math.random() < 0.5 ? '#FB95AF' : '#FFD1E0',
            });
            sim.spawnMs = 460 + Math.random() * 240;
          }
          sim.bubbles = sim.bubbles
            .map((b) => ({ ...b, y: b.y - b.vy * dtSec }))
            .filter((b) => b.y + b.r > -20);
        }
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const bg = ctx.createLinearGradient(0, 0, 0, BUBBLE_H);
        bg.addColorStop(0, '#FFF5F8');
        bg.addColorStop(1, '#FFE6EF');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, BUBBLE_W, BUBBLE_H);

        for (const b of sim.bubbles) {
          ctx.save();
          ctx.fillStyle = b.color;
          ctx.strokeStyle = '#C93262';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Glossy pearl highlight
          ctx.fillStyle = 'rgba(255,255,255,0.75)';
          ctx.beginPath();
          ctx.arc(b.x - b.r * 0.32, b.y - b.r * 0.32, b.r * 0.22, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handlePop = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const sim = simRef.current;
    if (sim.status !== 'PLAYING') return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = ((e.clientX - rect.left) / rect.width) * BUBBLE_W;
    const py = ((e.clientY - rect.top) / rect.height) * BUBBLE_H;

    for (let i = sim.bubbles.length - 1; i >= 0; i--) {
      const b = sim.bubbles[i];
      const dist = Math.hypot(px - b.x, py - b.y);
      if (dist <= b.r + 10) {
        sim.bubbles.splice(i, 1);
        sim.score += b.points;
        setScore(sim.score);
        if (sim.score > best) {
          setBest(sim.score);
          try {
            localStorage.setItem('ahu_bubble_best', String(sim.score));
          } catch {
            // ignore
          }
        }
        break;
      }
    }
  };

  return (
    <div className="bg-white border border-[#F5C6D6] rounded-2xl overflow-hidden shadow-xs">
      <div className="px-4 sm:px-5 py-3 bg-[#FFF9FB] border-b border-[#F5C6D6] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-4">
          <span>
            Score <strong className="font-mono text-sm text-[#B83260]">{score}</strong>
          </span>
          <span className="text-[#F5C6D6]">·</span>
          <span>
            Best <strong className="font-mono text-sm text-[#2D141C]">{best}</strong>
          </span>
        </div>
        <span className="font-mono font-semibold text-[#2D141C] tabular-nums">
          Time: {timeLeft}s
        </span>
      </div>

      <div className="relative bg-[#FFEBF2]">
        <canvas
          ref={canvasRef}
          width={BUBBLE_W}
          height={BUBBLE_H}
          onPointerDown={handlePop}
          aria-label="Bubble Pop canvas"
          className="w-full max-h-[360px] object-contain mx-auto block cursor-pointer touch-none"
        />
        {(status === 'IDLE' || status === 'OVER') && (
          <div className="absolute inset-0 bg-[#FFF5F8]/88 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="max-w-xs w-full bg-white border border-[#F5C6D6] rounded-2xl p-5 text-center space-y-3">
              <h3 className="font-serif text-2xl font-semibold text-[#2D141C]">
                {status === 'OVER' ? `Popped ${score} pts!` : 'Pink Bubble Pop'}
              </h3>
              <p className="text-xs text-[#6E4452] leading-relaxed">
                Tap or click drifting pastel pearl bubbles (+5 pts) and deeper rose bubbles (+15 pts) before they float away!
              </p>
              <button
                type="button"
                onClick={startGame}
                className="w-full py-2.5 px-4 bg-[#C93262] text-white text-xs font-semibold rounded-xl hover:bg-[#A82450]"
              >
                {status === 'OVER' ? 'Pop Again' : 'Start Bubble Pop'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// =========================================================================
// MAIN COMBINED SECTION: GAMES & LIVE LEADERBOARD
// =========================================================================

interface GamesLeaderboardSectionProps {
  sectionNumber?: string;
  currentUser: AppSessionUser | null;
}

export const GamesLeaderboardSection: React.FC<GamesLeaderboardSectionProps> = ({
  sectionNumber = '11',
  currentUser,
}) => {
  const [activeGame, setActiveGame] = useState<ArcadeGameId>('heart_catcher');
  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      return localStorage.getItem(PLAYER_NAME_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [draftName, setDraftName] = useState<string>(() => {
    try {
      return localStorage.getItem(PLAYER_NAME_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [leaderboard, setLeaderboard] = useState<GameScoreEntry[]>([]);
  const [boardFilter, setBoardFilter] = useState<'all' | ArcadeGameId>('all');
  const [pendingUnclaimedScore, setPendingUnclaimedScore] = useState<{
    gameId: ArcadeGameId;
    score: number;
  } | null>(null);
  const [scoreNotice, setScoreNotice] = useState<string | null>(null);
  const hasAutoSyncedNameRef = useRef<boolean>(false);

  useEffect(() => {
    if (!hasAutoSyncedNameRef.current && !playerName && currentUser?.displayName) {
      const clean = currentUser.displayName.trim().slice(0, 40);
      if (clean.length >= 2) {
        hasAutoSyncedNameRef.current = true;
        setPlayerName(clean);
        setDraftName(clean);
        try {
          localStorage.setItem(PLAYER_NAME_STORAGE_KEY, clean);
        } catch {
          // ignore
        }
      }
    }
  }, [currentUser?.displayName, playerName]);

  const loadLeaderboard = useCallback(async (filter: 'all' | ArcadeGameId) => {
    try {
      const scores = await fetchArcadeLeaderboardScores(
        filter === 'all' ? undefined : filter
      );
      setLeaderboard(scores);
    } catch {
      // keep existing scores if transient network issue occurs
    }
  }, []);

  useEffect(() => {
    void loadLeaderboard(boardFilter);
  }, [boardFilter, loadLeaderboard]);

  const savePlayerName = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftName.trim().slice(0, 40);
    if (cleaned.length < 2) {
      setScoreNotice('Please enter at least 2 characters for your leaderboard player name.');
      return;
    }
    setPlayerName(cleaned);
    try {
      localStorage.setItem(PLAYER_NAME_STORAGE_KEY, cleaned);
    } catch {
      // ignore
    }
    if (pendingUnclaimedScore) {
      const toClaim = pendingUnclaimedScore;
      setPendingUnclaimedScore(null);
      try {
        await submitArcadeLeaderboardScore({
          playerName: cleaned,
          gameId: toClaim.gameId,
          score: toClaim.score,
        });
        setScoreNotice(`Saved ${toClaim.score} pts on ${GAME_META[toClaim.gameId].label} for ${cleaned}!`);
        await loadLeaderboard(boardFilter);
      } catch (err) {
        setScoreNotice(
          err instanceof Error
            ? `Could not save score yet: ${err.message}`
            : 'Could not reach the leaderboard server right now. Please try again.'
        );
      }
    } else {
      setScoreNotice(`Playing as ${cleaned}. Your game scores will save to the live leaderboard automatically!`);
    }
  };

  const handleReportScore = useCallback(
    async (gameId: ArcadeGameId, score: number) => {
      if (score <= 0) return;
      const typedDraft = draftName.trim().slice(0, 40);
      const activePlayer = playerName.trim() || (typedDraft.length >= 2 ? typedDraft : '');
      if (activePlayer.length < 2) {
        setPendingUnclaimedScore({ gameId, score });
        setScoreNotice(
          `Great run (${score} ${GAME_META[gameId].unit})! Enter your player name above to save it to the live Leaderboard.`
        );
        return;
      }
      if (!playerName.trim()) {
        setPlayerName(activePlayer);
        try {
          localStorage.setItem(PLAYER_NAME_STORAGE_KEY, activePlayer);
        } catch {
          // ignore
        }
      }
      try {
        const res = await submitArcadeLeaderboardScore({
          playerName: activePlayer,
          gameId,
          score,
        });
        setScoreNotice(
          res.isPersonalBest
            ? `New Personal Best! ${activePlayer} posted ${score} on ${GAME_META[gameId].label}.`
            : `Score (${score}) logged for ${activePlayer}.`
        );
        await loadLeaderboard(boardFilter);
      } catch (err) {
        setScoreNotice(
          err instanceof Error
            ? `Could not save score to leaderboard: ${err.message}`
            : 'Could not save score to leaderboard right now.'
        );
      }
    },
    [playerName, draftName, boardFilter, loadLeaderboard]
  );

  const displayedScores = useMemo(() => leaderboard.slice(0, 10), [leaderboard]);

  return (
    <section
      id="pink-game"
      data-testid="games-leaderboard-section"
      className="scroll-mt-32 py-14 sm:py-20 bg-[#FFF5F8] border-b border-[#F5C6D6]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-medium uppercase tracking-widest text-[#B83260] mb-2 tabular-nums">
              {sectionNumber}. Heart Health Arcade &amp; Leaderboard
            </p>
            <h2
              className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#2D141C]"
              style={{ textWrap: 'balance' }}
            >
              Take a Break &amp; Play the Pink Arcade
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-[#6E4452] leading-relaxed">
              Done logging hours or reading? Unwind with four quick mini-games—just type a nickname (no password needed) to save your scores on the leaderboard.
            </p>
          </div>

          {/* Lightweight Name-Only Sign-In Bar */}
          <form
            onSubmit={savePlayerName}
            className="bg-white border border-[#F5C6D6] rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shadow-xs shrink-0"
          >
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#C93262] shrink-0" aria-hidden="true" />
              <input
                type="text"
                maxLength={40}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                aria-label="Arcade player nickname"
                placeholder="Enter your name to save scores"
                className="px-3 py-2 text-xs sm:text-sm bg-[#FFF9FB] border border-[#F5C6D6] rounded-lg text-[#2D141C] min-w-[200px]"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 min-h-[38px] bg-[#C93262] text-white text-xs font-semibold rounded-lg hover:bg-[#A82450] whitespace-nowrap"
            >
              {playerName ? 'Update Player Name' : 'Save Name'}
            </button>
          </form>
        </div>

        {scoreNotice && (
          <div
            role="status"
            className="p-3.5 rounded-xl bg-white border border-[#F5C6D6] text-xs font-medium text-[#A82450] flex items-center justify-between gap-3"
          >
            <span>{scoreNotice}</span>
            <button
              type="button"
              onClick={() => setScoreNotice(null)}
              className="text-[11px] font-semibold text-[#6E4452] hover:text-[#2D141C]"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* 4 Casual Mini-Game Selector */}
        <div
          role="tablist"
          aria-label="Choose mini-game"
          className="grid grid-cols-2 lg:grid-cols-4 gap-2.5"
        >
          {(
            [
              { id: 'heart_catcher', icon: Heart },
              { id: 'pink_sudoku', icon: LayoutGrid },
              { id: 'block_stacker', icon: Layers },
              { id: 'bubble_pop', icon: Award },
            ] as const
          ).map(({ id, icon: Icon }) => {
            const active = activeGame === id;
            const meta = GAME_META[id];
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveGame(id)}
                className={`p-3.5 rounded-2xl border text-left transition-colors flex flex-col gap-1 min-h-[76px] ${
                  active
                    ? 'bg-[#C93262] text-white border-[#C93262] shadow-xs'
                    : 'bg-white text-[#2D141C] border-[#F5C6D6] hover:bg-[#FFEBF2]'
                }`}
              >
                <div className="flex items-center gap-2 font-serif text-base font-semibold">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{meta.label}</span>
                </div>
                <p
                  className={`text-[11px] leading-snug ${
                    active ? 'text-white/90' : 'text-[#6E4452]'
                  }`}
                >
                  {meta.tagline}
                </p>
              </button>
            );
          })}
        </div>

        {/* Game Canvas + Live Leaderboard Side-by-Side */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8">
            {activeGame === 'heart_catcher' && (
              <PinkHeartGameSection
                embedded
                onScoreSubmitted={(score) => void handleReportScore('heart_catcher', score)}
              />
            )}
            {activeGame === 'pink_sudoku' && (
              <PinkSudokuGame
                onRoundComplete={(score) => void handleReportScore('pink_sudoku', score)}
              />
            )}
            {activeGame === 'block_stacker' && (
              <PinkBlockStackerGame
                onRoundComplete={(score) => void handleReportScore('block_stacker', score)}
              />
            )}
            {activeGame === 'bubble_pop' && (
              <BubblePopGame
                onRoundComplete={(score) => void handleReportScore('bubble_pop', score)}
              />
            )}
          </div>

          <aside className="lg:col-span-4 bg-white border border-[#F5C6D6] rounded-2xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 bg-[#FFF9FB] border-b border-[#F5C6D6] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-[#C93262]" aria-hidden="true" />
                  <h3 className="font-serif text-xl font-semibold text-[#2D141C]">
                    Live Leaderboard
                  </h3>
                </div>
                {playerName && (
                  <span className="text-[11px] font-semibold text-[#B83260] truncate max-w-[130px]">
                    Playing as {playerName}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setBoardFilter('all')}
                  className={`px-2.5 py-1 rounded-md font-semibold border ${
                    boardFilter === 'all'
                      ? 'bg-[#C93262] text-white border-[#C93262]'
                      : 'bg-white text-[#6E4452] border-[#F5C6D6]'
                  }`}
                >
                  All Games
                </button>
                {(Object.keys(GAME_META) as ArcadeGameId[]).map((gid) => (
                  <button
                    key={gid}
                    type="button"
                    onClick={() => setBoardFilter(gid)}
                    className={`px-2 py-1 rounded-md font-semibold border ${
                      boardFilter === gid
                        ? 'bg-[#C93262] text-white border-[#C93262]'
                        : 'bg-white text-[#6E4452] border-[#F5C6D6]'
                    }`}
                  >
                    {GAME_META[gid].label.split(' ').slice(-1)[0]}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-[#F5C6D6]">
              {displayedScores.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#6E4452] space-y-1">
                  <p className="font-semibold text-[#2D141C]">No high scores saved yet</p>
                  <p>Enter your name above and play any cozy mini-game to claim #1.</p>
                </div>
              ) : (
                displayedScores.map((entry, idx) => (
                  <div
                    key={entry.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center font-mono font-semibold shrink-0 ${
                          idx === 0
                            ? 'bg-[#C93262] text-white'
                            : idx < 3
                              ? 'bg-[#FFE6EF] text-[#B83260]'
                              : 'bg-[#FFF9FB] text-[#6E4452]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold text-[#2D141C] truncate">
                          {entry.playerName}
                        </p>
                        <p className="text-[11px] text-[#6E4452] truncate">
                          {GAME_META[entry.gameId]?.label || entry.gameId}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono font-semibold text-sm text-[#B83260] tabular-nums shrink-0">
                      {entry.score}
                    </span>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
};
