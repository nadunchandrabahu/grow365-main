export type LinkResult = { url: string; ok: boolean; detail: string };

export declare const PUBLIC_URLS: readonly string[];
export declare function checkLinks(
  urls: string[],
  fetchPage: (url: string) => Promise<{ status: number; url: string }>,
): Promise<LinkResult[]>;
