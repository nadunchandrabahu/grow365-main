/**
 * The page the reader loads (SPEC §7): the study's express_url, plus ?page-mode=static when the
 * server's reader_mode is "static". Anything else is page mode, Adobe's page as published
 * (chosen in spike 0.7). decideNavigation() accepts both forms.
 */
export function readerUrl(expressUrl: string, mode: string): string {
  if (mode !== 'static') return expressUrl;
  const url = new URL(expressUrl);
  url.searchParams.set('page-mode', 'static');
  return url.toString();
}
