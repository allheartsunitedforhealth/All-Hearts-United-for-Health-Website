import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  Heart,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  UserCheck,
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
  pink_snake: {
    label: 'Cozy Pink Snake',
    tagline: 'Guide a pastel rose snake to strawberry hearts with forgiving wrap-around walls.',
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
// MINI-GAME 2: COZY PINK SNAKE
// =========================================================================
const SNAKE_COLS = 20;
const SNAKE_ROWS = 14;

const CozyPinkSnakeGame: React.FC<{ onRoundComplete: (score: number) => void }> = ({
  onRoundComplete,
}) => {
  const [status, setStatus] = useState<'IDLE' | 'PLAYING' | 'PAUSED' | 'OVER'>('IDLE');
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => {
    try {
      return Number(localStorage.getItem('ahu_snake_best') || 0);
    } catch {
      return 0;
    }
  });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onCompleteRef = useRef(onRoundComplete);
  useEffect(() => {
    onCompleteRef.current = onRoundComplete;
  }, [onRoundComplete]);

  const stateRef = useRef<{
    snake: Array<{ x: number; y: number }>;
    dir: { x: number; y: number };
    nextDir: { x: number; y: number };
    berry: { x: number; y: number };
    score: number;
  }>({
    snake: [
      { x: 10, y: 7 },
      { x: 9, y: 7 },
      { x: 8, y: 7 },
    ],
    dir: { x: 1, y: 0 },
    nextDir: { x: 1, y: 0 },
    berry: { x: 14, y: 7 },
    score: 0,
  });

  const spawnBerry = (snake: Array<{ x: number; y: number }>) => {
    const occupied = new Set(snake.map((s) => `${s.x},${s.y}`));
    const free: Array<{ x: number; y: number }> = [];
    for (let x = 0; x < SNAKE_COLS; x++) {
      for (let y = 0; y < SNAKE_ROWS; y++) {
        if (!occupied.has(`${x},${y}`)) free.push({ x, y });
      }
    }
    return free[Math.floor(Math.random() * Math.max(1, free.length))] || { x: 4, y: 4 };
  };

  const startGame = () => {
    const initialSnake = [
      { x: 10, y: 7 },
      { x: 9, y: 7 },
      { x: 8, y: 7 },
    ];
    stateRef.current = {
      snake: initialSnake,
      dir: { x: 1, y: 0 },
      nextDir: { x: 1, y: 0 },
      berry: spawnBerry(initialSnake),
      score: 0,
    };
    setScore(0);
    setStatus('PLAYING');
  };

  const changeDirection = useCallback((nx: number, ny: number) => {
    const cur = stateRef.current.dir;
    if (cur.x + nx === 0 && cur.y + ny === 0) return;
    stateRef.current.nextDir = { x: nx, y: ny };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (status !== 'PLAYING') return;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        changeDirection(0, -1);
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        changeDirection(0, 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        changeDirection(-1, 0);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        changeDirection(1, 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [status, changeDirection]);

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cellW = w / SNAKE_COLS;
    const cellH = h / SNAKE_ROWS;

    ctx.fillStyle = '#FFF5F8';
    ctx.fillRect(0, 0, w, h);

    // Subtle gingham-dot grid
    ctx.fillStyle = 'rgba(251, 149, 175, 0.22)';
    for (let x = 0; x < SNAKE_COLS; x++) {
      for (let y = 0; y < SNAKE_ROWS; y++) {
        ctx.beginPath();
        ctx.arc((x + 0.5) * cellW, (y + 0.5) * cellH, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Berry target
    const b = stateRef.current.berry;
    ctx.fillStyle = '#C93262';
    ctx.beginPath();
    ctx.arc((b.x + 0.5) * cellW, (b.y + 0.5) * cellH, Math.min(cellW, cellH) * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFE3EC';
    ctx.beginPath();
    ctx.arc((b.x + 0.4) * cellW, (b.y + 0.38) * cellH, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Snake segments
    stateRef.current.snake.forEach((seg, idx) => {
      const isHead = idx === 0;
      ctx.fillStyle = isHead ? '#A82450' : idx % 2 === 0 ? '#FB95AF' : '#F47EA1';
      const pad = isHead ? 2 : 3.5;
      ctx.beginPath();
      ctx.roundRect(
        seg.x * cellW + pad,
        seg.y * cellH + pad,
        cellW - pad * 2,
        cellH - pad * 2,
        7
      );
      ctx.fill();
    });
  }, []);

  useEffect(() => {
    drawCanvas();
  }, [drawCanvas]);

  useEffect(() => {
    if (status !== 'PLAYING') {
      drawCanvas();
      return;
    }
    const interval = window.setInterval(() => {
      const st = stateRef.current;
      st.dir = st.nextDir;
      const head = st.snake[0];
      const nextX = (head.x + st.dir.x + SNAKE_COLS) % SNAKE_COLS;
      const nextY = (head.y + st.dir.y + SNAKE_ROWS) % SNAKE_ROWS;

      const ateBerry = nextX === st.berry.x && nextY === st.berry.y;
      const bodyToCheck = ateBerry ? st.snake : st.snake.slice(0, -1);
      if (bodyToCheck.some((s) => s.x === nextX && s.y === nextY)) {
        setStatus('OVER');
        if (st.score > 0) {
          onCompleteRef.current(st.score);
        }
        drawCanvas();
        return;
      }

      const nextSnake = [{ x: nextX, y: nextY }, ...st.snake];
      if (!ateBerry) {
        nextSnake.pop();
      } else {
        st.score += 10;
        setScore(st.score);
        if (st.score > best) {
          setBest(st.score);
          try {
            localStorage.setItem('ahu_snake_best', String(st.score));
          } catch {
            // ignore
          }
        }
        st.berry = spawnBerry(nextSnake);
      }
      st.snake = nextSnake;
      drawCanvas();
    }, 145);

    return () => window.clearInterval(interval);
  }, [status, best, drawCanvas]);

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
        <div className="flex items-center gap-2">
          {status === 'PLAYING' && (
            <button
              type="button"
              onClick={() => setStatus('PAUSED')}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#F5C6D6] rounded-lg font-semibold text-[#2D141C] hover:bg-[#FFEBF2]"
            >
              <Pause className="w-3.5 h-3.5 text-[#C93262]" />
              <span>Pause</span>
            </button>
          )}
          {status === 'PAUSED' && (
            <button
              type="button"
              onClick={() => setStatus('PLAYING')}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#C93262] text-white rounded-lg font-semibold"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Resume</span>
            </button>
          )}
          {status !== 'IDLE' && (
            <button
              type="button"
              onClick={startGame}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#F5C6D6] rounded-lg font-semibold text-[#2D141C] hover:bg-[#FFEBF2]"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#C93262]" />
              <span>Restart</span>
            </button>
          )}
        </div>
      </div>

      <div className="relative bg-[#FFEBF2]">
        <canvas
          ref={canvasRef}
          width={640}
          height={448}
          aria-label="Cozy Pink Snake board"
          className="w-full max-h-[360px] object-contain mx-auto block"
        />
        {(status === 'IDLE' || status === 'OVER' || status === 'PAUSED') && (
          <div className="absolute inset-0 bg-[#FFF5F8]/88 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="max-w-xs w-full bg-white border border-[#F5C6D6] rounded-2xl p-5 text-center space-y-3">
              <h3 className="font-serif text-2xl font-semibold text-[#2D141C]">
                {status === 'OVER'
                  ? `Score: ${score} pts`
                  : status === 'PAUSED'
                    ? 'Snake Paused'
                    : 'Cozy Pink Snake'}
              </h3>
              <p className="text-xs text-[#6E4452] leading-relaxed">
                {status === 'OVER'
                  ? 'Sweet run! Wrap-around walls keep things gentle—avoid bumping your own ribbon tail.'
                  : 'Use Arrow Keys / WASD or the tap pad below to collect strawberry hearts (+10 each).'}
              </p>
              <button
                type="button"
                onClick={status === 'PAUSED' ? () => setStatus('PLAYING') : startGame}
                className="w-full py-2.5 px-4 bg-[#C93262] text-white text-xs font-semibold rounded-xl hover:bg-[#A82450]"
              >
                {status === 'PAUSED' ? 'Resume Snake' : status === 'OVER' ? 'Play Again' : 'Start Snake'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Tap D-Pad for Mobile & Relaxed Mouse Play */}
      <div className="px-4 py-3 bg-[#FFF9FB] border-t border-[#F5C6D6] flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[#6E4452]">Walls wrap around · Each berry +10 pts</p>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Snake Left"
            onClick={() => changeDirection(-1, 0)}
            className="w-11 h-10 flex items-center justify-center rounded-lg bg-white border border-[#F5C6D6] hover:bg-[#FFEBF2]"
          >
            <ArrowLeft className="w-4 h-4 text-[#C93262]" />
          </button>
          <button
            type="button"
            aria-label="Snake Up"
            onClick={() => changeDirection(0, -1)}
            className="w-11 h-10 flex items-center justify-center rounded-lg bg-white border border-[#F5C6D6] hover:bg-[#FFEBF2]"
          >
            <ArrowUp className="w-4 h-4 text-[#C93262]" />
          </button>
          <button
            type="button"
            aria-label="Snake Down"
            onClick={() => changeDirection(0, 1)}
            className="w-11 h-10 flex items-center justify-center rounded-lg bg-white border border-[#F5C6D6] hover:bg-[#FFEBF2]"
          >
            <ArrowDown className="w-4 h-4 text-[#C93262]" />
          </button>
          <button
            type="button"
            aria-label="Snake Right"
            onClick={() => changeDirection(1, 0)}
            className="w-11 h-10 flex items-center justify-center rounded-lg bg-white border border-[#F5C6D6] hover:bg-[#FFEBF2]"
          >
            <ArrowRight className="w-4 h-4 text-[#C93262]" />
          </button>
        </div>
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
  currentUser: AppSessionUser | null;
}

export const GamesLeaderboardSection: React.FC<GamesLeaderboardSectionProps> = ({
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

  useEffect(() => {
    if (!playerName && currentUser?.displayName) {
      const clean = currentUser.displayName.slice(0, 40);
      setDraftName(clean);
    }
  }, [currentUser?.displayName, playerName]);

  const loadLeaderboard = useCallback(async (filter: 'all' | ArcadeGameId) => {
    const scores = await fetchArcadeLeaderboardScores(
      filter === 'all' ? undefined : filter
    );
    setLeaderboard(scores);
  }, []);

  useEffect(() => {
    void loadLeaderboard(boardFilter);
  }, [boardFilter, loadLeaderboard]);

  const savePlayerName = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftName.trim().slice(0, 40);
    if (cleaned.length < 2) return;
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
        const res = await submitArcadeLeaderboardScore({
          playerName: cleaned,
          gameId: toClaim.gameId,
          score: toClaim.score,
        });
        setScoreNotice(`Saved ${toClaim.score} pts on ${GAME_META[toClaim.gameId].label} for ${cleaned}!`);
        if (boardFilter === 'all' || boardFilter === toClaim.gameId) {
          setLeaderboard(res.leaderboard);
        } else {
          await loadLeaderboard(boardFilter);
        }
      } catch {
        // non-blocking
      }
    }
  };

  const handleReportScore = useCallback(
    async (gameId: ArcadeGameId, score: number) => {
      if (score <= 0) return;
      const activePlayer = playerName.trim();
      if (!activePlayer) {
        setPendingUnclaimedScore({ gameId, score });
        setScoreNotice(
          `Great run (${score} ${GAME_META[gameId].unit})! Enter your player name above to save it to the live Leaderboard.`
        );
        return;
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
      } catch {
        // ignore network hiccup
      }
    },
    [playerName, boardFilter, loadLeaderboard]
  );

  const displayedScores = useMemo(() => leaderboard.slice(0, 10), [leaderboard]);

  return (
    <section
      id="pink-game"
      data-testid="games-leaderboard-section"
      className="scroll-mt-20 py-12 sm:py-20 bg-[#FFF5F8] border-t border-b border-[#F5C6D6]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-widest text-[#B83260] mb-1.5">
              04. Games &amp; Leaderboard · Cozy Pink Arcade
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#2D141C]">
              Take a Cozy Break &amp; Climb the Pink Arcade Leaderboard
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#6E4452] leading-relaxed">
              Finished logging volunteer hours or reading cardiovascular research? Unwind with four gentle, easy-to-play pink mini-games. Sign in with just your name—zero passwords needed—to save high scores to our live leaderboard.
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
              { id: 'pink_snake', icon: Sparkles },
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
            {activeGame === 'pink_snake' && (
              <CozyPinkSnakeGame
                onRoundComplete={(score) => void handleReportScore('pink_snake', score)}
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
