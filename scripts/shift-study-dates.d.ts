import type { Server } from 'node:http';

export declare const MAX_SHIFT_DAYS: number;
export declare function parseShiftDays(value: unknown): number;
export declare function shiftSql(days: number): string;
export declare function isLocalTarget(stderr: string): boolean;
export declare function shiftStudyDates(days: number, run?: (sql: string) => string): void;
export declare function createShiftServer(options: {
  token: string;
  shift?: (days: number) => void;
}): {
  server: Server;
  listen(): Promise<number>;
  netShift(): number;
  close(): Promise<void>;
};
