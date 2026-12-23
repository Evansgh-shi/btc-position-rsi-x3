export type Point = {
  date: string; price: number; position: number | null; rsi: number; fear: number | null; ma200: number;
  trend: "up" | "down"; blockHeight: number | null; wwi: number | null; wavePhase: "rising" | "falling" | null;
  marketContribution: number | null; cycleContribution: number | null;
};
export type MarketData = {
  current: Point & { position: number; fear: number; wwi: number; blockHeight: number; wavePhase: "rising" | "falling"; marketContribution: number; cycleContribution: number; change24h: number; high24h: number; low24h: number; rsiFrame: string };
  history: Point[];
  meta: {
    schemaVersion: number; priceSource: string; fearSource: string; updatedAt: string;
    priceUpdatedAt: string; fearUpdatedAt: string; formula: string; endpoint: string;
    degraded: false; rsiMethod: string; fearSourceId: "cmc"; fearSourceUrl: string; fearHistoryStart: string;
    modelId: "arcsine-70-80-20-wwi"; blockSource: "mempool.space" | "blockstream.info"; blockObservedAt: string;
  };
};
export function isMarketData(value: unknown): value is MarketData;
export function rsi(values: number[], period?: number): number | null;
export function arcsineArea(signal: number): number;
export function wolfyWave(height: number): { wwi: number; wavePhase: "rising" | "falling" };
export function weightedAllocation(rsiValue: number, fear: number, wwi: number): { position: number; marketContribution: number; cycleContribution: number };
export function buildMarketData(input: unknown): MarketData;
