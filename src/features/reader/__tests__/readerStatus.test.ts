import {
  classifyLoadError,
  readerStatus,
  type ReaderStatus,
} from '@/features/reader/lib/readerStatus';

// Task 2.5, SPEC §7 and spike 0.7: reveal the page on its first content (not onLoadEnd); our own
// error and offline states replace Android's error page, and nothing reveals an error page.
const loading: ReaderStatus = { kind: 'loading' };

describe('readerStatus', () => {
  it('reveals the page on its first content', () => {
    expect(readerStatus(loading, { type: 'content' })).toEqual({ kind: 'ready' });
  });

  it('also reveals when loading ends without a content message (script didn’t run)', () => {
    expect(readerStatus(loading, { type: 'load-end' })).toEqual({ kind: 'ready' });
  });

  it('shows an error, and the page’s own messages can’t hide it', () => {
    const failed = readerStatus(loading, { type: 'error', error: 'offline' });
    expect(failed).toEqual({ kind: 'error', error: 'offline' });
    expect(readerStatus(failed, { type: 'content' })).toBe(failed);
    expect(readerStatus(failed, { type: 'load-end' })).toBe(failed);
  });

  it('an error after the page appeared still shows the error', () => {
    expect(readerStatus({ kind: 'ready' }, { type: 'error', error: 'failed' })).toEqual({
      kind: 'error',
      error: 'failed',
    });
  });

  it('retry starts loading again', () => {
    expect(readerStatus({ kind: 'error', error: 'failed' }, { type: 'retry' })).toEqual(loading);
  });
});

describe('classifyLoadError', () => {
  it.each([
    ['net::ERR_INTERNET_DISCONNECTED', undefined],
    ['net::ERR_NAME_NOT_RESOLVED', undefined],
    ['net::ERR_ADDRESS_UNREACHABLE', undefined],
    ['net::ERR_NETWORK_CHANGED', undefined],
    ['net::ERR_CONNECTION_TIMED_OUT', undefined],
    ['The Internet connection appears to be offline.', -1009], // iOS
    ['A server with the specified hostname could not be found.', -1003], // iOS
    ['The network connection was lost.', -1005], // iOS
  ])('“%s” (%s) means offline', (description, code) => {
    expect(classifyLoadError({ description, code })).toBe('offline');
  });

  it.each([
    ['net::ERR_SSL_PROTOCOL_ERROR', undefined],
    ['HTTP 500', 500],
    ['', undefined],
  ])('“%s” (%s) is any other failure', (description, code) => {
    expect(classifyLoadError({ description, code })).toBe('failed');
  });
});
