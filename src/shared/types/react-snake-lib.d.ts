declare module '@json2d/react-snake-lib/dist/index.es.js' {
  import type { ComponentType, CSSProperties } from 'react';

  export interface SnakePosition {
    x: number;
    y: number;
  }

  export interface SnakeKeyBinding {
    type: 'key' | 'code';
    value: string;
  }

  export interface SnakeKeySet {
    up: SnakeKeyBinding;
    down: SnakeKeyBinding;
    left: SnakeKeyBinding;
    right: SnakeKeyBinding;
  }

  export interface SnakeProps {
    startOnLoad?: boolean;
    initialSnake?: SnakePosition[];
    initialApple?: SnakePosition;
    initialDirection?: 'up' | 'down' | 'left' | 'right';
    paused?: boolean;
    onScoreChange?(score: number): void;
    onGameOver?(): void;
    onGameStart?(): void;
    width?: string;
    height?: string;
    bgColor?: string;
    innerBorderColor?: string;
    snakeSpeed?: number;
    borderColor?: string;
    snakeColor?: string;
    snakeHeadColor?: string;
    appleColor?: string;
    borderRadius?: number;
    snakeHeadRadius?: number;
    borderWidth?: number;
    shakeBoard?: boolean;
    boxShadow?: string;
    size?: number;
    startGameText?: string;
    startButtonStyle?: CSSProperties;
    startButtonHoverStyle?: CSSProperties;
    noWall?: boolean;
    keyMaps: SnakeKeySet[];
  }

  export const Snake: ComponentType<SnakeProps>;
  export const WASD_KEY_SET: SnakeKeySet;
  export const ARROWS_KEY_SET: SnakeKeySet;
  export const TOP_LEFT_CORNER_3_DOWN_SNAKE: SnakePosition[];
}
