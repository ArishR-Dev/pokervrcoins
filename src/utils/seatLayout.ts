import { TablePlayer } from '../types/poker';

export type SeatRotationDeg = 0 | 90 | 180 | 270;
export type TableEdge = 'bottom' | 'left' | 'top' | 'right';
export type TableLayoutMode = 'portrait' | 'landscape' | 'desktop-oval';

export interface SeatPlacement {
  player: TablePlayer;
  edge: TableEdge;
  rotation: SeatRotationDeg;
  xPct: number;
  yPct: number;
}

export interface RingGridLayout {
  bottom: SeatPlacement[];
  left: SeatPlacement[];
  top: SeatPlacement[];
  right: SeatPlacement[];
  all: SeatPlacement[];
}

/**
 * Computes CSS rotation angle (clockwise degrees) so that a player seated outside
 * the given edge of a shared flat device sees their complete interface upright.
 *
 * - bottom player sits below screen looking up    -> 0 deg
 * - left player sits left of screen looking right  -> 90 deg
 * - top player sits above screen looking down      -> 180 deg
 * - right player sits right of screen looking left -> 270 deg
 */
export function getRotationForEdge(edge: TableEdge): SeatRotationDeg {
  switch (edge) {
    case 'bottom':
      return 0;
    case 'left':
      return 90;
    case 'top':
      return 180;
    case 'right':
      return 270;
  }
}

/**
 * Derives the facing edge from normalized (0..100, 0..100) table coordinates
 * relative to the table center (50, 50).
 */
export function getEdgeFromCoordinates(xPct: number, yPct: number): TableEdge {
  const dx = xPct - 50;
  const dy = yPct - 50;
  if (Math.abs(dy) >= Math.abs(dx)) {
    return dy < 0 ? 'top' : 'bottom';
  }
  return dx < 0 ? 'left' : 'right';
}

export function getRotationFromCoordinates(xPct: number, yPct: number): SeatRotationDeg {
  return getRotationForEdge(getEdgeFromCoordinates(xPct, yPct));
}

/**
 * Clockwise perimeter coordinates around the desktop oval for 2-8 players.
 * Coordinates are balanced so adjacent rotated seat frames do not overlap.
 */
export function getDesktopOvalCoordinates(playerCount: number): Array<[number, number]> {
  if (playerCount <= 2) {
    return [
      [50, 88],
      [50, 12],
    ];
  }
  if (playerCount === 3) {
    return [
      [50, 88],
      [12, 26],
      [88, 26],
    ];
  }
  if (playerCount === 4) {
    return [
      [50, 88],
      [10, 50],
      [50, 12],
      [90, 50],
    ];
  }
  if (playerCount === 5) {
    return [
      [50, 88],
      [10, 58],
      [27, 12],
      [73, 12],
      [90, 58],
    ];
  }
  if (playerCount === 6) {
    return [
      [50, 88],
      [10, 68],
      [10, 30],
      [50, 11],
      [90, 30],
      [90, 68],
    ];
  }
  if (playerCount === 7) {
    return [
      [50, 89],
      [10, 68],
      [10, 30],
      [32, 11],
      [68, 11],
      [90, 30],
      [90, 68],
    ];
  }
  return [
    [68, 89],
    [32, 89],
    [10, 68],
    [10, 30],
    [32, 11],
    [68, 11],
    [90, 30],
    [90, 68],
  ];
}

export function computeDesktopOvalLayout(players: TablePlayer[]): SeatPlacement[] {
  const coords = getDesktopOvalCoordinates(players.length);
  return players.map((player, idx) => {
    const [xPct, yPct] = coords[idx] ?? [50, 50];
    const edge = getEdgeFromCoordinates(xPct, yPct);
    return {
      player,
      edge,
      rotation: getRotationForEdge(edge),
      xPct,
      yPct,
    };
  });
}

function makePlacement(
  player: TablePlayer,
  edge: TableEdge,
  xPct: number,
  yPct: number
): SeatPlacement {
  return {
    player,
    edge,
    rotation: getRotationForEdge(edge),
    xPct,
    yPct,
  };
}

/**
 * Calculates edge assignments and per-seat orientations for Portrait and Landscape
 * around-the-table layouts for 2–8 players. Always derives rotation dynamically from
 * each seat's assigned edge/position and adapts specifically to Portrait vs Landscape.
 */
export function computeRingGridLayout(
  players: TablePlayer[],
  orientation: 'portrait' | 'landscape'
): RingGridLayout {
  const n = players.length;
  const bottom: SeatPlacement[] = [];
  const left: SeatPlacement[] = [];
  const top: SeatPlacement[] = [];
  const right: SeatPlacement[] = [];

  if (n === 0) {
    return { bottom, left, top, right, all: [] };
  }

  if (n === 1) {
    bottom.push(makePlacement(players[0], 'bottom', 50, 88));
  } else if (n === 2) {
    if (orientation === 'portrait') {
      // Top (P1 facing down 180°) vs Bottom (P2 facing up 0°)
      top.push(makePlacement(players[0], 'top', 50, 14));
      bottom.push(makePlacement(players[1], 'bottom', 50, 86));
    } else {
      // Left (P1 facing right 90°) vs Right (P2 facing left 270°)
      left.push(makePlacement(players[0], 'left', 14, 50));
      right.push(makePlacement(players[1], 'right', 86, 50));
    }
  } else if (n === 3) {
    if (orientation === 'portrait') {
      bottom.push(makePlacement(players[0], 'bottom', 50, 88));
      top.push(makePlacement(players[1], 'top', 28, 12));
      top.push(makePlacement(players[2], 'top', 72, 12));
    } else {
      bottom.push(makePlacement(players[0], 'bottom', 50, 88));
      left.push(makePlacement(players[1], 'left', 12, 50));
      right.push(makePlacement(players[2], 'right', 88, 50));
    }
  } else if (n === 4) {
    bottom.push(makePlacement(players[0], 'bottom', 50, 88));
    left.push(makePlacement(players[1], 'left', 10, 50));
    top.push(makePlacement(players[2], 'top', 50, 12));
    right.push(makePlacement(players[3], 'right', 90, 50));
  } else if (n === 5) {
    bottom.push(makePlacement(players[0], 'bottom', 50, 88));
    left.push(makePlacement(players[1], 'left', 10, 50));
    top.push(makePlacement(players[2], 'top', 32, 12));
    top.push(makePlacement(players[3], 'top', 68, 12));
    right.push(makePlacement(players[4], 'right', 90, 50));
  } else if (n === 6) {
    bottom.push(makePlacement(players[1], 'bottom', 32, 88));
    bottom.push(makePlacement(players[0], 'bottom', 68, 88));
    left.push(makePlacement(players[2], 'left', 10, 50));
    top.push(makePlacement(players[3], 'top', 32, 12));
    top.push(makePlacement(players[4], 'top', 68, 12));
    right.push(makePlacement(players[5], 'right', 90, 50));
  } else if (n === 7) {
    if (orientation === 'portrait') {
      bottom.push(makePlacement(players[1], 'bottom', 32, 88));
      bottom.push(makePlacement(players[0], 'bottom', 68, 88));
      left.push(makePlacement(players[2], 'left', 10, 66));
      left.push(makePlacement(players[3], 'left', 10, 34));
      top.push(makePlacement(players[4], 'top', 32, 12));
      top.push(makePlacement(players[5], 'top', 68, 12));
      right.push(makePlacement(players[6], 'right', 90, 50));
    } else {
      bottom.push(makePlacement(players[1], 'bottom', 32, 88));
      bottom.push(makePlacement(players[0], 'bottom', 68, 88));
      left.push(makePlacement(players[2], 'left', 10, 50));
      top.push(makePlacement(players[3], 'top', 32, 12));
      top.push(makePlacement(players[4], 'top', 68, 12));
      right.push(makePlacement(players[5], 'right', 90, 34));
      right.push(makePlacement(players[6], 'right', 90, 66));
    }
  } else {
    // 8 players: 2 bottom (0°), 2 left (90°), 2 top (180°), 2 right (270°)
    bottom.push(makePlacement(players[1], 'bottom', 32, 88));
    bottom.push(makePlacement(players[0], 'bottom', 68, 88));
    left.push(makePlacement(players[2], 'left', 10, 66));
    left.push(makePlacement(players[3], 'left', 10, 34));
    top.push(makePlacement(players[4], 'top', 32, 12));
    top.push(makePlacement(players[5], 'top', 68, 12));
    right.push(makePlacement(players[6], 'right', 90, 34));
    right.push(makePlacement(players[7], 'right', 90, 66));
  }

  return {
    bottom,
    left,
    top,
    right,
    all: [...bottom, ...left, ...top, ...right],
  };
}
