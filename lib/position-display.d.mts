export type PositionMode = "rounded" | "precise";
export function displayPosition(position: number, mode: PositionMode): number;
export function formatPosition(position: number, mode: PositionMode): string;
export function smoothPositionSegment(x0: number, y0: number, x1: number, y1: number): [number, number, number, number, number, number];
