/**
 * What the reader shows over the WebView (SPEC §7, lessons from spike 0.7):
 * - the cover while loading, revealed on the page's first content (`onLoadEnd` waits 30–60 s
 *   for every image and tracker, so it's only the fallback when the script didn't run);
 * - our own error or offline state instead of Android's "Webpage not available" page, which a
 *   content signal from that error page must never hide.
 */
export type LoadError = 'offline' | 'failed';

export type ReaderStatus =
  { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; error: LoadError };

export type ReaderEvent =
  | { type: 'content' }
  | { type: 'load-end' }
  | { type: 'error'; error: LoadError }
  | { type: 'retry' };

export function readerStatus(status: ReaderStatus, event: ReaderEvent): ReaderStatus {
  switch (event.type) {
    case 'content':
    case 'load-end':
      return status.kind === 'loading' ? { kind: 'ready' } : status;
    case 'error':
      return { kind: 'error', error: event.error };
    case 'retry':
      return { kind: 'loading' };
  }
}

// Android (Chromium net errors) and iOS (NSURLErrorDomain codes) that mean "no connection".
const OFFLINE_ANDROID =
  /ERR_(INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|ADDRESS_UNREACHABLE|NETWORK_CHANGED|CONNECTION_TIMED_OUT|CONNECTION_REFUSED|CONNECTION_RESET|TIMED_OUT|PROXY_CONNECTION_FAILED)/;
const OFFLINE_IOS = new Set([-1001, -1003, -1004, -1005, -1009, -1020]);

export function classifyLoadError(error: { description?: string; code?: number }): LoadError {
  if (typeof error.code === 'number' && OFFLINE_IOS.has(error.code)) return 'offline';
  if (typeof error.description === 'string' && OFFLINE_ANDROID.test(error.description)) {
    return 'offline';
  }
  return 'failed';
}
