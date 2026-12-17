import type { Server } from 'node:http';

export declare const MAX_SHIFT_DAYS: number;
export declare function parseShiftDays(value: unknown): number;
export declare function shiftSql(days: number): string;
export declare function isLocalTarget(stderr: string): boolean;
export declare function shiftStudyDates(days: number, run?: (sql: string) => string): void;
export declare function socialSql(email: unknown, provider: unknown): string;
export declare function makeSocialAccount(
  email: unknown,
  provider: unknown,
  run?: (sql: string) => string,
): void;
export declare const MAX_HISTORY_DAYS: number;
export declare function parseHistoryDays(value: unknown): number[];
export declare function historySql(email: unknown, days: unknown): string;
export declare function giveReadingHistory(
  email: unknown,
  days: unknown,
  run?: (sql: string) => string,
): void;
export declare function createShiftServer(options: {
  token: string;
  shift?: (days: number) => void;
  social?: (email: unknown, provider: unknown) => void;
  history?: (email: unknown, days: unknown) => void;
}): {
  server: Server;
  listen(): Promise<number>;
  netShift(): number;
  close(): Promise<void>;
};
