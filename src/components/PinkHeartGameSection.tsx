import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  pickFallingItemKind,
  readPinkGameBestScore,
  resolveBasketCatch,
  SWEET_RUSH_DURATION_SEC,
  writePinkGameBestScore,
  type FallingItemKind,
  type PinkGameMode,
  type PinkGameState,
} from '../utils/pinkGame';

interface FallingEntity {
  id: number;
  kind: FallingItemKind;
  x: number;
  y: number;
  radius: number;
  vy: number;
  swayPhase: number;
  swayAmp: number;
}

interface FloatingPopup {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  ttlMs: number;
}

interface SparkleParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  ttlMs: number;
  maxTtlMs: number;
}

const LOGICAL_WIDTH = 720;
const LOGICAL_HEIGHT = 420;
const BASKET_WIDTH = 104;
const BASKET_HEIGHT = 36;
const BASKET_Y = LOGICAL_HEIGHT - 48;

const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

interface PinkHeartGameSectionProps {
  embedded?: boolean;
  onScoreSubmitted?: (score: number) => void;
}

export const PinkHeartGameSection: React.FC<PinkHeartGameSectionProps> = ({
  embedded = false,
  onScoreSubmitted,
}) => {
  const [gameState, setGameState] = useState<PinkGameState>('TITLE_MENU');
  const [mode, setMode] = useState<PinkGameMode>('sweet_rush');
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [timeLeftSec, setTimeLeftSec] = useState(SWEET_RUSH_DURATION_SEC);
  const [bestScore, setBestScore] = useState(() =>
    readPinkGameBestScore('sweet_rush')
  );
  const [isNewBest, setIsNewBest] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [floatyActive, setFloatyActive] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const gameStateRef = useRef<PinkGameState>(gameState);
  const modeRef = useRef<PinkGameMode>(mode);
  const soundRef = useRef<boolean>(soundEnabled);

  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  useEffect(() => {
    modeRef.current = mode;
    setBestScore(readPinkGameBestScore(mode));
  }, [mode]);

  useEffect(() => {
    soundRef.current = soundEnabled;
  }, [soundEnabled]);

  const simRef = useRef<{
    basketX: number;
    targetBasketX: number | null;
    keys: { left: boolean; right: boolean };
    entities: FallingEntity[];
    popups: FloatingPopup[];
    particles: SparkleParticle[];
    nextEntityId: number;
    spawnTimerMs: number;
    slowMotionMs: number;
    elapsedRushMs: number;
    score: number;
    streak: number;
    bestStreak: number;
  }>({
    basketX: LOGICAL_WIDTH / 2,
    targetBasketX: null,
    keys: { left: false, right: false },
    entities: [],
    popups: [],
    particles: [],
    nextEntityId: 1,
    spawnTimerMs: 320,
    slowMotionMs: 0,
    elapsedRushMs: 0,
    score: 0,
    streak: 0,
    bestStreak: 0,
  });

  const playChime = useCallback((kind: FallingItemKind, nextStreak: number) => {
    if (!soundRef.current || typeof window === 'undefined') return;
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtor) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtor();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (kind === 'grumpy_cloud') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(160, now + 0.16);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.start(now);
        osc.stop(now + 0.19);
        return;
      }

      const noteIdx = Math.min(
        PENTATONIC_HZ.length - 1,
        Math.max(0, (nextStreak - 1) % PENTATONIC_HZ.length)
      );
      const baseHz =
        kind === 'double_heart'
          ? PENTATONIC_HZ[noteIdx] * 1.25
          : PENTATONIC_HZ[noteIdx];
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseHz, now);
      if (kind === 'double_heart' || kind === 'berry_sparkle') {
        osc.frequency.exponentialRampToValueAtTime(baseHz * 1.25, now + 0.14);
      }
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.23);
    } catch {
      // ignore audio errors
    }
  }, []);

  const spawnBurst = (
    x: number,
    y: number,
    color: string,
    count: number
  ) => {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 55 + Math.random() * 90;
      simRef.current.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 35,
        size: 3 + Math.random() * 3.5,
        color,
        ttlMs: 420,
        maxTtlMs: 420,
      });
    }
  };

  const lastSubmittedCozyScoreRef = useRef<number>(0);

  const onScoreSubmittedRef = useRef(onScoreSubmitted);
  useEffect(() => {
    onScoreSubmittedRef.current = onScoreSubmitted;
  }, [onScoreSubmitted]);

  const submitCozyProgressIfNeeded = useCallback(() => {
    if (modeRef.current !== 'cozy_endless') return;
    const currentScore = simRef.current.score;
    if (currentScore > lastSubmittedCozyScoreRef.current) {
      const updatedBest = writePinkGameBestScore('cozy_endless', currentScore);
      setBestScore(updatedBest);
      lastSubmittedCozyScoreRef.current = currentScore;
      onScoreSubmittedRef.current?.(currentScore);
    }
  }, []);

  const resetAndStartGame = useCallback(
    (chosenMode: PinkGameMode = modeRef.current) => {
      submitCozyProgressIfNeeded();
      lastSubmittedCozyScoreRef.current = 0;

      const s = simRef.current;
      s.basketX = LOGICAL_WIDTH / 2;
      s.targetBasketX = null;
      s.keys = { left: false, right: false };
      s.entities = [];
      s.popups = [];
      s.particles = [];
      s.spawnTimerMs = 240;
      s.slowMotionMs = 0;
      s.elapsedRushMs = 0;
      s.score = 0;
      s.streak = 0;
      s.bestStreak = 0;

      setScore(0);
      setStreak(0);
      setBestStreak(0);
      setIsNewBest(false);
      setFloatyActive(false);
      setTimeLeftSec(SWEET_RUSH_DURATION_SEC);
      setMode(chosenMode);
      modeRef.current = chosenMode;
      setGameState('PLAYING');
      gameStateRef.current = 'PLAYING';
    },
    [submitCozyProgressIfNeeded]
  );

  const finishRound = useCallback(() => {
    const finalScore = simRef.current.score;
    const prevBest = readPinkGameBestScore(modeRef.current);
    const updatedBest = writePinkGameBestScore(modeRef.current, finalScore);
    setBestScore(updatedBest);
    setIsNewBest(finalScore > 0 && finalScore > prevBest);
    setGameState('GAME_OVER');
    gameStateRef.current = 'GAME_OVER';
    if (finalScore > 0) {
      onScoreSubmittedRef.current?.(finalScore);
    }
  }, []);

  // Keyboard movement listeners when game is active
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (gameStateRef.current !== 'PLAYING') return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        simRef.current.keys.left = true;
        simRef.current.targetBasketX = null;
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        simRef.current.keys.right = true;
        simRef.current.targetBasketX = null;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        simRef.current.keys.left = false;
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        simRef.current.keys.right = false;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Main 60fps Canvas Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = LOGICAL_WIDTH * dpr;
    canvas.height = LOGICAL_HEIGHT * dpr;

    let lastTime = performance.now();

    const drawMiniHeart = (
      cx: number,
      cy: number,
      size: number,
      fill: string,
      stroke: string
    ) => {
      ctx.save();
      ctx.translate(cx, cy);
      const s = size / 24;
      ctx.scale(s, s);
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.bezierCurveTo(-13, -2, -16, -13, -7, -17);
      ctx.bezierCurveTo(-2, -19, 0, -14, 0, -12);
      ctx.bezierCurveTo(0, -14, 2, -19, 7, -17);
      ctx.bezierCurveTo(16, -13, 13, -2, 0, 8);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = stroke;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    };

    const drawEntity = (ent: FallingEntity) => {
      if (ent.kind === 'pink_heart') {
        drawMiniHeart(ent.x, ent.y + 4, 28, '#FB95AF', '#A32753');
        // Cute soft shine highlight
        ctx.fillStyle = '#FFE3EC';
        ctx.beginPath();
        ctx.arc(ent.x - 6, ent.y - 6, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'double_heart') {
        drawMiniHeart(ent.x - 6, ent.y + 4, 24, '#FB95AF', '#801824');
        drawMiniHeart(ent.x + 8, ent.y + 7, 20, '#E84D79', '#801824');
      } else if (ent.kind === 'berry_sparkle') {
        // Cozy pink strawberry milk / breeze star charm
        ctx.save();
        ctx.translate(ent.x, ent.y);
        ctx.fillStyle = '#FFD1E0';
        ctx.strokeStyle = '#C93262';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        drawMiniHeart(0, 4, 14, '#E24A77', '#801824');
        ctx.restore();
      } else {
        // Sleepy grumpy little lavender-pink cloud
        ctx.save();
        ctx.translate(ent.x, ent.y);
        ctx.fillStyle = '#EADAE4';
        ctx.strokeStyle = '#8F7183';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(-10, 2, 10, Math.PI * 0.5, Math.PI * 1.5);
        ctx.arc(-2, -6, 11, Math.PI, Math.PI * 2);
        ctx.arc(10, 0, 10, Math.PI * 1.5, Math.PI * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Little sleepy face
        ctx.fillStyle = '#5E4252';
        ctx.beginPath();
        ctx.arc(-4, 1, 1.6, 0, Math.PI * 2);
        ctx.arc(5, 1, 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0.5, 6, 3.2, Math.PI, 0);
        ctx.strokeStyle = '#5E4252';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }
    };

    const drawBasket = (bx: number) => {
      const left = bx - BASKET_WIDTH / 2;
      const top = BASKET_Y;

      ctx.save();
      // Soft ground shadow
      ctx.fillStyle = 'rgba(163, 39, 83, 0.12)';
      ctx.beginPath();
      ctx.ellipse(bx, top + BASKET_HEIGHT + 7, BASKET_WIDTH * 0.44, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Woven pink tray body
      ctx.fillStyle = '#F78FB3';
      ctx.strokeStyle = '#9D224D';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(left + 6, top);
      ctx.lineTo(left + BASKET_WIDTH - 6, top);
      ctx.lineTo(left + BASKET_WIDTH - 14, top + BASKET_HEIGHT);
      ctx.lineTo(left + 14, top + BASKET_HEIGHT);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Cute cream ribbon rim
      ctx.fillStyle = '#FFF5F8';
      ctx.strokeStyle = '#C93262';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(left, top - 6, BASKET_WIDTH, 11, 5);
      ctx.fill();
      ctx.stroke();

      // Center heart emblem on basket
      drawMiniHeart(bx, top + 23, 14, '#FFE2EC', '#9D224D');
      ctx.restore();
    };

    const renderScene = (dtMs: number) => {
      const s = simRef.current;

      // Update simulation when actively playing
      if (gameStateRef.current === 'PLAYING') {
        const dtSec = Math.min(0.05, dtMs / 1000);

        if (modeRef.current === 'sweet_rush') {
          s.elapsedRushMs += dtMs;
          const remaining = Math.max(
            0,
            Math.ceil((SWEET_RUSH_DURATION_SEC * 1000 - s.elapsedRushMs) / 1000)
          );
          setTimeLeftSec(remaining);
          if (s.elapsedRushMs >= SWEET_RUSH_DURATION_SEC * 1000) {
            finishRound();
          }
        }

        if (s.slowMotionMs > 0) {
          s.slowMotionMs = Math.max(0, s.slowMotionMs - dtMs);
          if (s.slowMotionMs === 0) setFloatyActive(false);
        }

        // Move basket smoothly
        const halfW = BASKET_WIDTH / 2 + 8;
        const keyboardSpeed = 480;
        if (s.keys.left) s.basketX -= keyboardSpeed * dtSec;
        if (s.keys.right) s.basketX += keyboardSpeed * dtSec;
        if (s.targetBasketX !== null) {
          const diff = s.targetBasketX - s.basketX;
          s.basketX += diff * Math.min(1, dtSec * 18);
        }
        s.basketX = Math.max(halfW, Math.min(LOGICAL_WIDTH - halfW, s.basketX));

        // Spawn falling items
        s.spawnTimerMs -= dtMs;
        if (s.spawnTimerMs <= 0) {
          const kind = pickFallingItemKind(Math.random());
          const progressFactor =
            modeRef.current === 'sweet_rush'
              ? Math.min(1, s.elapsedRushMs / (SWEET_RUSH_DURATION_SEC * 1000))
              : Math.min(0.65, s.score / 60);
          const baseSpeed = 125 + progressFactor * 85 + Math.random() * 45;

          s.entities.push({
            id: s.nextEntityId++,
            kind,
            x: 34 + Math.random() * (LOGICAL_WIDTH - 68),
            y: -24,
            radius: 20,
            vy: baseSpeed,
            swayPhase: Math.random() * Math.PI * 2,
            swayAmp: kind === 'grumpy_cloud' ? 12 : 20,
          });
          s.spawnTimerMs = Math.max(380, 740 - progressFactor * 240);
        }

        const speedMultiplier = s.slowMotionMs > 0 ? 0.58 : 1;
        const remainingEntities: FallingEntity[] = [];

        for (const ent of s.entities) {
          ent.y += ent.vy * speedMultiplier * dtSec;
          ent.swayPhase += dtSec * 2.4;
          ent.x = Math.max(
            24,
            Math.min(
              LOGICAL_WIDTH - 24,
              ent.x + Math.sin(ent.swayPhase) * ent.swayAmp * dtSec
            )
          );

          const withinX = Math.abs(ent.x - s.basketX) <= BASKET_WIDTH / 2 + 12;
          const withinY =
            ent.y + ent.radius >= BASKET_Y - 6 &&
            ent.y - ent.radius <= BASKET_Y + BASKET_HEIGHT;

          if (withinX && withinY) {
            const res = resolveBasketCatch({
              kind: ent.kind,
              currentScore: s.score,
              currentStreak: s.streak,
              bestStreak: s.bestStreak,
              mode: modeRef.current,
            });
            s.score = res.nextScore;
            s.streak = res.nextStreak;
            s.bestStreak = res.nextBestStreak;

            setScore(res.nextScore);
            setStreak(res.nextStreak);
            setBestStreak(res.nextBestStreak);

            if (res.slowMotionMs > 0) {
              s.slowMotionMs = res.slowMotionMs;
              setFloatyActive(true);
            }

            if (modeRef.current === 'cozy_endless') {
              const updatedBest = writePinkGameBestScore(
                'cozy_endless',
                res.nextScore
              );
              setBestScore(updatedBest);
            }

            playChime(ent.kind, res.nextStreak);
            spawnBurst(
              ent.x,
              BASKET_Y,
              ent.kind === 'grumpy_cloud' ? '#B99BB0' : '#FB95AF',
              ent.kind === 'double_heart' ? 12 : 8
            );

            s.popups.push({
              id: s.nextEntityId++,
              x: ent.x,
              y: BASKET_Y - 14,
              text: res.feedbackText,
              color: ent.kind === 'grumpy_cloud' ? '#6E4452' : '#A32753',
              ttlMs: 750,
            });
            continue;
          }

          if (ent.y < LOGICAL_HEIGHT + 36) {
            remainingEntities.push(ent);
          }
        }
        s.entities = remainingEntities;

        // Update particles & popups
        s.particles = s.particles
          .map((p) => ({
            ...p,
            x: p.x + p.vx * dtSec,
            y: p.y + p.vy * dtSec,
            vy: p.vy + 180 * dtSec,
            ttlMs: p.ttlMs - dtMs,
          }))
          .filter((p) => p.ttlMs > 0);

        s.popups = s.popups
          .map((pop) => ({
            ...pop,
            y: pop.y - 36 * dtSec,
            ttlMs: pop.ttlMs - dtMs,
          }))
          .filter((pop) => pop.ttlMs > 0);
      }

      // Draw sky backdrop
      ctx.save();
      ctx.scale(dpr, dpr);

      const bgGrad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
      bgGrad.addColorStop(0, '#FFF5F8');
      bgGrad.addColorStop(1, '#FFE6EF');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

      // Soft decorative pink hills at the bottom
      ctx.fillStyle = '#FFD7E6';
      ctx.beginPath();
      ctx.moveTo(0, LOGICAL_HEIGHT - 36);
      ctx.quadraticCurveTo(180, LOGICAL_HEIGHT - 64, 380, LOGICAL_HEIGHT - 34);
      ctx.quadraticCurveTo(560, LOGICAL_HEIGHT - 12, LOGICAL_WIDTH, LOGICAL_HEIGHT - 40);
      ctx.lineTo(LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.lineTo(0, LOGICAL_HEIGHT);
      ctx.closePath();
      ctx.fill();

      // Subtle floating background polka hearts
      ctx.fillStyle = 'rgba(251, 149, 175, 0.22)';
      const dots = [
        [95, 80, 6],
        [240, 130, 4],
        [430, 70, 5],
        [610, 110, 6],
        [160, 230, 4],
        [540, 215, 5],
      ];
      for (const [dx, dy, r] of dots) {
        ctx.beginPath();
        ctx.arc(dx, dy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw entities
      for (const ent of s.entities) {
        drawEntity(ent);
      }

      // Draw basket
      drawBasket(s.basketX);

      // Draw particles
      for (const p of s.particles) {
        ctx.globalAlpha = Math.max(0, p.ttlMs / p.maxTtlMs);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Draw floating feedback popups
      for (const pop of s.popups) {
        ctx.globalAlpha = Math.min(1, pop.ttlMs / 350);
        ctx.font = '700 16px "Plus Jakarta Sans", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    };

    const tick = (now: number) => {
      const dtMs = now - lastTime;
      lastTime = now;
      renderScene(dtMs);
      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, [finishRound, playChime]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (gameState !== 'PLAYING') return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const relX = ((e.clientX - rect.left) / rect.width) * LOGICAL_WIDTH;
    simRef.current.targetBasketX = relX;
  };

  const handleNudge = (direction: 'left' | 'right', active: boolean) => {
    simRef.current.targetBasketX = null;
    simRef.current.keys[direction] = active;
  };

  return (
    <section
      id={embedded ? undefined : 'pink-game'}
      data-testid="pink-heart-game-section"
      className={
        embedded
          ? 'bg-transparent'
          : 'scroll-mt-20 py-12 sm:py-20 bg-[#FFF5F8] border-t border-b border-[#F5C6D6]'
      }
    >
      <div className={embedded ? 'space-y-4' : 'max-w-5xl mx-auto px-4 sm:px-6 space-y-5 sm:space-y-6'}>
        {!embedded && (
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-widest text-[#B83260] mb-1.5">
                Cozy Pink Break
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#2D141C]">
                Sweet Heart Catcher
              </h2>
              <p className="mt-1.5 text-sm text-[#6E4452] max-w-xl leading-relaxed">
                Need a quick brain break? Catch falling pink hearts and double-heart charms in your woven basket—zero stress, just cute pink fun.
              </p>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              aria-label={soundEnabled ? 'Mute game sounds' : 'Unmute game sounds'}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#F5C6D6] rounded-lg text-xs font-semibold text-[#2D141C] hover:bg-[#FFEBF2] transition-colors whitespace-nowrap"
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-[#C93262]" aria-hidden="true" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-[#6E4452]" aria-hidden="true" />
              )}
              <span>{soundEnabled ? 'Chimes On' : 'Muted'}</span>
            </button>

            {gameState !== 'TITLE_MENU' && mode === 'cozy_endless' && score > 0 && (
              <button
                type="button"
                onClick={submitCozyProgressIfNeeded}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#FFF0E7] border border-[#F7B99B] rounded-lg text-xs font-semibold text-[#C93262] hover:bg-[#FFE6EF] transition-colors whitespace-nowrap"
              >
                <Heart className="w-3.5 h-3.5 fill-[#FB95AF]" aria-hidden="true" />
                <span>Save Score</span>
              </button>
            )}

            {gameState === 'PLAYING' && (
              <button
                type="button"
                onClick={() => {
                  submitCozyProgressIfNeeded();
                  setGameState('PAUSED');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#F5C6D6] rounded-lg text-xs font-semibold text-[#2D141C] hover:bg-[#FFEBF2] transition-colors whitespace-nowrap"
              >
                <Pause className="w-3.5 h-3.5 text-[#C93262]" aria-hidden="true" />
                <span>Pause</span>
              </button>
            )}

            {gameState === 'PAUSED' && (
              <button
                type="button"
                onClick={() => setGameState('PLAYING')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#C93262] text-white rounded-lg text-xs font-semibold hover:bg-[#A82450] transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Resume</span>
              </button>
            )}

            {gameState !== 'TITLE_MENU' && (
              <button
                type="button"
                onClick={() => resetAndStartGame(mode)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#F5C6D6] rounded-lg text-xs font-semibold text-[#2D141C] hover:bg-[#FFEBF2] transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#C93262]" aria-hidden="true" />
              <span>Restart</span>
            </button>
          )}
        </div>

        {/* Game Card Frame */}
        <div className="bg-white border border-[#F5C6D6] rounded-2xl overflow-hidden shadow-xs">
          {/* Tidy Top HUD Strip (never covers gameplay) */}
          <div className="px-4 sm:px-5 py-3 bg-[#FFF9FB] border-b border-[#F5C6D6] flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:gap-5">
              <div>
                <span className="text-[#6E4452]">Hearts</span>{' '}
                <strong
                  data-testid="pink-game-score"
                  className="font-mono text-sm text-[#B83260] tabular-nums"
                >
                  {score}
                </strong>
              </div>
              <span aria-hidden="true" className="text-[#F5C6D6]">
                ·
              </span>
              <div>
                <span className="text-[#6E4452]">Streak</span>{' '}
                <strong className="font-mono text-sm text-[#2D141C] tabular-nums">
                  {streak}
                </strong>
              </div>
              <span aria-hidden="true" className="text-[#F5C6D6]">
                ·
              </span>
              <div>
                <span className="text-[#6E4452]">Best</span>{' '}
                <strong className="font-mono text-sm text-[#2D141C] tabular-nums">
                  {bestScore}
                </strong>
              </div>
              {floatyActive && (
                <>
                  <span aria-hidden="true" className="text-[#F5C6D6]">
                    ·
                  </span>
                  <span className="font-semibold text-[#C93262]">
                    Berry Floaty Breeze Active
                  </span>
                </>
              )}
            </div>

            <div className="font-mono font-semibold text-[#2D141C] tabular-nums">
              {mode === 'sweet_rush'
                ? `Time: ${timeLeftSec}s`
                : 'Cozy Free Play · No Timer'}
            </div>
          </div>

          {/* Arena Canvas Container */}
          <div className="relative bg-[#FFEBF2]">
            <canvas
              ref={canvasRef}
              onPointerMove={handlePointerMove}
              onPointerDown={(e) => {
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore pointer capture errors on synthetic test events
                }
                handlePointerMove(e);
              }}
              aria-label="Sweet Heart Catcher game canvas"
              className="w-full h-[280px] sm:h-[400px] block touch-none cursor-pointer select-none"
            />

            {/* Title Menu Overlay */}
            {gameState === 'TITLE_MENU' && (
              <div className="absolute inset-0 bg-[#FFF5F8]/88 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
                <div className="max-w-md w-full bg-white border border-[#F5C6D6] rounded-2xl p-4 sm:p-6 text-center space-y-3 sm:space-y-4 shadow-sm">
                  <div className="mx-auto w-12 h-12 rounded-2xl bg-[#FFE6EF] border border-[#F5C6D6] flex items-center justify-center">
                    <Heart
                      className="w-6 h-6 text-[#E24A77] fill-[#FB95AF]"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="font-serif text-2xl font-semibold text-[#2D141C]">
                      Ready to Catch Some Hearts?
                    </h3>
                    <p className="text-xs sm:text-sm text-[#6E4452] leading-relaxed">
                      Slide your mouse, drag your finger, or use arrow keys to catch pink hearts (+1), double hearts (+3), and berry charms (+2 &amp; slow-mo) while dodging grumpy clouds.
                    </p>
                  </div>

                  {/* Mode Selector */}
                  <div
                    role="group"
                    aria-label="Select game mode"
                    className="grid grid-cols-2 gap-2 p-1 bg-[#FFF5F8] border border-[#F5C6D6] rounded-xl"
                  >
                    <button
                      type="button"
                      onClick={() => setMode('sweet_rush')}
                      className={`px-2 sm:px-3 py-2 min-h-[44px] text-[11px] sm:text-xs font-semibold rounded-lg transition-colors leading-tight ${
                        mode === 'sweet_rush'
                          ? 'bg-[#C93262] text-white'
                          : 'text-[#6E4452] hover:text-[#2D141C]'
                      }`}
                    >
                      45s Sweet Rush
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('cozy_endless')}
                      className={`px-2 sm:px-3 py-2 min-h-[44px] text-[11px] sm:text-xs font-semibold rounded-lg transition-colors leading-tight ${
                        mode === 'cozy_endless'
                          ? 'bg-[#C93262] text-white'
                          : 'text-[#6E4452] hover:text-[#2D141C]'
                      }`}
                    >
                      Cozy Free Play
                    </button>
                  </div>

                  <button
                    type="button"
                    data-testid="pink-game-start-btn"
                    onClick={() => resetAndStartGame(mode)}
                    className="w-full py-3 px-5 min-h-[44px] bg-[#C93262] text-white text-sm font-semibold rounded-xl hover:bg-[#A82450] transition-colors"
                  >
                    Start Game
                  </button>
                </div>
              </div>
            )}

            {/* Pause Overlay */}
            {gameState === 'PAUSED' && (
              <div className="absolute inset-0 bg-[#FFF5F8]/82 backdrop-blur-xs flex items-center justify-center p-5">
                <div className="max-w-xs w-full bg-white border border-[#F5C6D6] rounded-2xl p-6 text-center space-y-4">
                  <h3 className="font-serif text-2xl font-semibold text-[#2D141C]">
                    Game Paused
                  </h3>
                  <p className="text-xs text-[#6E4452]">
                    Take a sip of tea and jump right back in whenever you&apos;re ready.
                  </p>
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => setGameState('PLAYING')}
                      className="w-full py-2.5 px-4 bg-[#C93262] text-white text-xs font-semibold rounded-lg hover:bg-[#A82450]"
                    >
                      Resume
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        submitCozyProgressIfNeeded();
                        setGameState('TITLE_MENU');
                      }}
                      className="w-full py-2 px-4 bg-[#FFF5F8] border border-[#F5C6D6] text-[#2D141C] text-xs font-semibold rounded-lg hover:bg-[#FFEBF2]"
                    >
                      Back to Menu
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Game Over / Round Summary Overlay */}
            {gameState === 'GAME_OVER' && (
              <div className="absolute inset-0 bg-[#FFF5F8]/88 backdrop-blur-xs flex items-center justify-center p-5">
                <div className="max-w-sm w-full bg-white border border-[#F5C6D6] rounded-2xl p-6 text-center space-y-4 shadow-sm">
                  <div className="mx-auto w-12 h-12 rounded-2xl bg-[#FFE6EF] border border-[#F5C6D6] flex items-center justify-center">
                    <Heart
                      className="w-6 h-6 text-[#C93262] fill-[#FB95AF]"
                      aria-hidden="true"
                    />
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-[#B83260]">
                      {isNewBest ? 'New Personal Best' : 'Sweet Round Complete'}
                    </p>
                    <h3 className="font-serif text-3xl font-semibold text-[#2D141C] mt-1">
                      {score} Hearts Caught
                    </h3>
                    <p className="text-xs text-[#6E4452] mt-1">
                      Best Streak: {bestStreak} · High Score: {bestScore}
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={() => resetAndStartGame(mode)}
                      className="flex-1 py-2.5 px-4 bg-[#C93262] text-white text-xs font-semibold rounded-lg hover:bg-[#A82450] whitespace-nowrap"
                    >
                      Play Again
                    </button>
                    <button
                      type="button"
                      onClick={() => setGameState('TITLE_MENU')}
                      className="flex-1 py-2.5 px-4 bg-[#FFF5F8] border border-[#F5C6D6] text-[#2D141C] text-xs font-semibold rounded-lg hover:bg-[#FFEBF2] whitespace-nowrap"
                    >
                      Change Mode
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Mobile / Clickable Arrow Controls + Legend */}
          <div className="px-4 sm:px-5 py-3 bg-[#FFF9FB] border-t border-[#F5C6D6] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#6E4452]">
            <p className="leading-relaxed">
              Pink Heart +1 · Double Heart +3 · Berry Charm +2 &amp; Slow-Mo · Grumpy Cloud resets streak
            </p>
            <div className="flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                aria-label="Move basket left"
                onPointerDown={() => handleNudge('left', true)}
                onPointerUp={() => handleNudge('left', false)}
                onPointerCancel={() => handleNudge('left', false)}
                onPointerLeave={() => handleNudge('left', false)}
                className="inline-flex items-center justify-center w-14 h-12 touch-none select-none rounded-xl bg-white border border-[#F5C6D6] text-[#2D141C] hover:bg-[#FFEBF2] active:scale-95 transition-transform"
              >
                <ChevronLeft className="w-5 h-5 text-[#C93262]" />
              </button>
              <button
                type="button"
                aria-label="Move basket right"
                onPointerDown={() => handleNudge('right', true)}
                onPointerUp={() => handleNudge('right', false)}
                onPointerCancel={() => handleNudge('right', false)}
                onPointerLeave={() => handleNudge('right', false)}
                className="inline-flex items-center justify-center w-14 h-12 touch-none select-none rounded-xl bg-white border border-[#F5C6D6] text-[#2D141C] hover:bg-[#FFEBF2] active:scale-95 transition-transform"
              >
                <ChevronRight className="w-5 h-5 text-[#C93262]" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
