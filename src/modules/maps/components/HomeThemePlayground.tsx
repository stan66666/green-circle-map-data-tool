import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Pause, Play, RotateCcw } from 'lucide-react';
import {
  ARROWS_KEY_SET,
  Snake,
  WASD_KEY_SET,
} from '@json2d/react-snake-lib/dist/index.es.js';

import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';

const HIGH_SCORE_KEY = 'green-circle.home-snake.high-score';
const BOARD_SIZE = 16;

type SnakeGameStatus = 'idle' | 'running' | 'finished';
type SnakeDirection = 'up' | 'down' | 'left' | 'right';

const initialSnake = [
  { x: 1, y: 8 },
  { x: 2, y: 8 },
  { x: 3, y: 8 },
];

const themeCopy = {
  minimal: {
    code: 'SNAKE / LOCAL',
    title: '贪吃蛇',
    description: '吃掉红点，别撞墙，也别咬到自己。',
    bgColor: '#f5f7f6',
    borderColor: '#dce3df',
    innerBorderColor: '#e8edeb',
    snakeColor: '#587b6d',
    snakeHeadColor: '#286d57',
    appleColor: '#b7353e',
  },
  anime: {
    code: '图鉴巡游挑战',
    title: '小蛇出发',
    description: '吃掉闪光能量，让队伍越变越长。',
    bgColor: '#f5efe1',
    borderColor: '#d8ccb3',
    innerBorderColor: '#e1d6c2',
    snakeColor: '#396b57',
    snakeHeadColor: '#836332',
    appleColor: '#a23d36',
  },
  technology: {
    code: 'GRID RUNNER // ONLINE',
    title: '网格追踪程序',
    description: '回收琥珀数据节点，避免触碰网格边界。',
    bgColor: '#0d151f',
    borderColor: '#33495c',
    innerBorderColor: '#192836',
    snakeColor: '#88ded2',
    snakeHeadColor: '#edf3f8',
    appleColor: '#edc17c',
  },
} as const;

function readHighScore(): number {
  try {
    const value = Number.parseInt(window.localStorage.getItem(HIGH_SCORE_KEY) ?? '0', 10);
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

function writeHighScore(score: number) {
  try {
    window.localStorage.setItem(HIGH_SCORE_KEY, String(score));
  } catch {
    // Local storage is optional; the game remains playable without it.
  }
}

function dispatchDirection(direction: SnakeDirection) {
  const keys: Record<SnakeDirection, { key: string; code: string }> = {
    up: { key: 'ArrowUp', code: 'ArrowUp' },
    down: { key: 'ArrowDown', code: 'ArrowDown' },
    left: { key: 'ArrowLeft', code: 'ArrowLeft' },
    right: { key: 'ArrowRight', code: 'ArrowRight' },
  };
  const selected = keys[direction];
  window.document.dispatchEvent(new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    key: selected.key,
    code: selected.code,
  }));
}

export function HomeThemePlayground() {
  const theme = useInterfaceSettingsStore((state) => state.theme);
  const [status, setStatus] = useState<SnakeGameStatus>('idle');
  const [paused, setPaused] = useState(false);
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(readHighScore);
  const [gameSession, setGameSession] = useState(0);
  const boardRef = useRef<HTMLDivElement>(null);
  const copy = themeCopy[theme];

  useEffect(() => {
    if (status !== 'running') return;
    const preventPageMovement = (event: KeyboardEvent) => {
      if (
        event.code === 'ArrowUp' ||
        event.code === 'ArrowDown' ||
        event.code === 'ArrowLeft' ||
        event.code === 'ArrowRight' ||
        event.code === 'KeyW' ||
        event.code === 'KeyA' ||
        event.code === 'KeyS' ||
        event.code === 'KeyD'
      ) {
        event.preventDefault();
      }
      if (event.code === 'Space') {
        event.preventDefault();
        setPaused((current) => !current);
      }
    };
    window.document.addEventListener('keydown', preventPageMovement, { capture: true });
    return () => window.document.removeEventListener('keydown', preventPageMovement, { capture: true });
  }, [status]);

  function startGame() {
    setScore(0);
    setPaused(false);
    setStatus('running');
    setGameSession((session) => session + 1);
    window.setTimeout(() => boardRef.current?.focus(), 0);
  }

  function handleScoreChange(nextScore: number) {
    setScore(nextScore);
    if (nextScore <= highScore) return;
    setHighScore(nextScore);
    writeHighScore(nextScore);
  }

  function handleGameOver() {
    setPaused(false);
    setStatus('finished');
  }

  return (
    <section
      className={`home-theme-playground home-snake-game snake-status-${status}${paused ? ' is-paused' : ''}`}
      aria-label="首页贪吃蛇小游戏"
      data-game-status={status}
    >
      <header className="home-snake-hud">
        <div className="home-snake-title">
          <small>{copy.code}</small>
          <strong>{copy.title}</strong>
        </div>
        {theme === 'technology' && status !== 'idle' && (
          <div className="home-snake-tech-link" aria-label="网格追踪状态">
            <span aria-hidden="true" />
            <small>TACTICAL LINK</small>
            <strong>
              {status === 'running' ? (paused ? '追踪暂停' : '节点追踪中') : '等待指令'}
            </strong>
          </div>
        )}
        <dl className="home-snake-scoreboard">
          <div><dt>本局</dt><dd>{score}</dd></div>
          <div><dt>最高</dt><dd>{highScore}</dd></div>
          <div><dt>速度</dt><dd>标准</dd></div>
          <div><dt>棋盘</dt><dd>{`${BOARD_SIZE} × ${BOARD_SIZE}`}</dd></div>
        </dl>
        {status === 'idle' && (
          <button className="button home-snake-primary home-snake-idle-action" type="button" onClick={startGame}>
            <Play size={16} aria-hidden="true" />
            开始贪吃蛇
          </button>
        )}
      </header>

      {status !== 'idle' && <div className="home-snake-body">
        <div className="home-snake-stage">
          {theme === 'technology' && (
            <div className="home-snake-tech-telemetry" aria-hidden="true">
              <small>LIVE TELEMETRY</small>
              <strong>路径遥测</strong>
              <div><span>导航链路</span><b>{paused ? 'HOLD' : 'READY'}</b></div>
              <div><span>追踪得分</span><b>{String(score).padStart(3, '0')}</b></div>
              <div><span>边界协议</span><b>ACTIVE</b></div>
              <i />
            </div>
          )}

          <div
            className="home-snake-board-wrap"
            ref={boardRef}
            role="application"
            aria-label="贪吃蛇棋盘"
            tabIndex={0}
          >
            <Snake
              key={gameSession}
              startOnLoad={status === 'running'}
              initialSnake={initialSnake}
              initialDirection="right"
              paused={paused}
              onScoreChange={handleScoreChange}
              onGameOver={handleGameOver}
              onGameStart={() => setStatus('running')}
              width="100%"
              height="100%"
              size={BOARD_SIZE}
              snakeSpeed={200}
              bgColor={copy.bgColor}
              borderColor={copy.borderColor}
              innerBorderColor={copy.innerBorderColor}
              snakeColor={copy.snakeColor}
              snakeHeadColor={copy.snakeHeadColor}
              appleColor={copy.appleColor}
              borderRadius={0}
              snakeHeadRadius={theme === 'anime' ? 6 : 1}
              borderWidth={1}
              boxShadow="none"
              shakeBoard={false}
              noWall={false}
              keyMaps={[WASD_KEY_SET, ARROWS_KEY_SET]}
              startGameText=""
              startButtonStyle={{ display: 'none' }}
              startButtonHoverStyle={{ display: 'none' }}
            />

            {theme === 'technology' && <span className="home-snake-tech-scan" aria-hidden="true" />}

            {status !== 'running' && (
              <div className="home-snake-overlay">
                <span className="home-snake-emblem" aria-hidden="true"><i /></span>
                <strong>{status === 'finished' ? '本局结束' : '准备进入循环圈'}</strong>
                <p>
                  {status === 'finished'
                    ? `本局得到 ${score} 分，再试一次可以刷新纪录。`
                    : copy.description}
                </p>
                <button className="button home-snake-primary" type="button" onClick={startGame}>
                  {status === 'finished'
                    ? <RotateCcw size={16} aria-hidden="true" />
                    : <Play size={16} aria-hidden="true" />}
                  {status === 'finished' ? '重新开始' : '开始贪吃蛇'}
                </button>
              </div>
            )}

            {status === 'running' && paused && (
              <div className="home-snake-pause-layer" role="status">
                <Pause size={22} aria-hidden="true" />
                <strong>已暂停</strong>
              </div>
            )}
          </div>

          {theme === 'technology' && (
            <div className="home-snake-tech-sector" aria-hidden="true">
              <span>SECTOR 16-A</span>
              <b>{status === 'running' ? 'LOCKED' : 'STANDBY'}</b>
            </div>
          )}
        </div>

        <aside className="home-snake-controls">
          {theme === 'technology' && (
            <div className="home-snake-tech-command" aria-hidden="true">
              <span><i /> COMMAND INPUT</span>
              <b>{paused ? 'PAUSED' : 'ONLINE'}</b>
            </div>
          )}
          <div>
            <small>方向控制</small>
            <strong>方向键 / WASD</strong>
            <p>{copy.description}</p>
          </div>
          <div className="home-snake-dpad" aria-label="屏幕方向键">
            <button type="button" aria-label="向上" onClick={() => dispatchDirection('up')}><ArrowUp size={17} /></button>
            <button type="button" aria-label="向左" onClick={() => dispatchDirection('left')}><ArrowLeft size={17} /></button>
            <button type="button" aria-label="向下" onClick={() => dispatchDirection('down')}><ArrowDown size={17} /></button>
            <button type="button" aria-label="向右" onClick={() => dispatchDirection('right')}><ArrowRight size={17} /></button>
          </div>
          <div className="home-snake-actions">
            <button
              type="button"
              disabled={status !== 'running'}
              aria-pressed={paused}
              onClick={() => setPaused((current) => !current)}
            >
              {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
              {paused ? '继续' : '暂停'}
            </button>
            <button type="button" onClick={startGame}>
              <RotateCcw size={15} aria-hidden="true" />
              重开
            </button>
          </div>
        </aside>
      </div>}
    </section>
  );
}
