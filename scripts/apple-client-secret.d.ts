export declare const MAX_DAYS: number;

export declare function makeClientSecret(input: {
  privateKeyPem: string;
  teamId: string;
  keyId: string;
  clientId: string;
  nowMs: number;
  days: number;
}): { token: string; expiresAt: Date };

export declare function parseArgs(argv: string[]): {
  keyPath: string;
  teamId: string;
  keyId: string;
  clientId: string;
  days: number;
};
