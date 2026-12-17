import type { LegalPage } from '../src/features/legal/lib/types';

export declare const PAGE_SLUGS: readonly string[];
export declare const CONTENTS_MIN_SECTIONS: number;
export declare function parseLegalMarkdown(slug: string, source: string): LegalPage;
export declare function renderPageHtml(page: LegalPage, pages: readonly LegalPage[]): string;
export declare function renderModule(pages: readonly LegalPage[]): string;
export declare function staleOutputs(): string[];
export declare function sections(page: LegalPage): { id: string; text: string }[];
