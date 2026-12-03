import { MAX_MESSAGE_LENGTH, parseReaderMessage } from '@/features/reader/lib/messages';

describe('parseReaderMessage', () => {
  it('accepts a scroll depth between 0 and 1', () => {
    expect(parseReaderMessage('{"type":"scroll","depth":0.42}')).toEqual({
      type: 'scroll',
      depth: 0.42,
    });
  });

  it('accepts a metrics report, with unknown measurements as null', () => {
    expect(
      parseReaderMessage(
        JSON.stringify({
          type: 'metrics',
          firstContentMs: 812,
          largestContentMs: null,
          transferBytes: 1048576,
          resourceCount: 37,
        }),
      ),
    ).toEqual({
      type: 'metrics',
      firstContentMs: 812,
      largestContentMs: null,
      transferBytes: 1048576,
      resourceCount: 37,
    });
  });

  it('accepts the first-content signal the reader injects (task 2.5)', () => {
    expect(parseReaderMessage('{"type":"content"}')).toEqual({ type: 'content' });
    expect(parseReaderMessage('{"type":"content","html":"<p>"}')).toEqual({ type: 'content' });
  });

  it('accepts a tap on the page, for full-screen reading (2026-12-04)', () => {
    expect(parseReaderMessage('{"type":"tap"}')).toEqual({ type: 'tap' });
    expect(parseReaderMessage('{"type":"tap","x":5}')).toEqual({ type: 'tap' });
    expect(parseReaderMessage('{"type":"taps"}')).toBeNull();
  });

  it('drops extra fields it was not expecting', () => {
    expect(parseReaderMessage('{"type":"scroll","depth":1,"token":"abc"}')).toEqual({
      type: 'scroll',
      depth: 1,
    });
  });

  it.each([
    ['not JSON', 'hello'],
    ['an unknown type', '{"type":"navigate","url":"https://evil.example"}'],
    ['a depth above 1', '{"type":"scroll","depth":1.5}'],
    ['a negative depth', '{"type":"scroll","depth":-0.1}'],
    ['a depth that is not a number', '{"type":"scroll","depth":"0.5"}'],
    ['NaN smuggled as null', '{"type":"scroll","depth":null}'],
    ['negative metrics', '{"type":"metrics","firstContentMs":-1}'],
    ['a JSON array', '[1,2,3]'],
    ['JSON null', 'null'],
    ['an empty string', ''],
  ])('ignores %s', (_label, data) => {
    expect(parseReaderMessage(data)).toBeNull();
  });

  it('ignores oversized messages without parsing them', () => {
    const huge = JSON.stringify({
      type: 'scroll',
      depth: 0.5,
      pad: 'x'.repeat(MAX_MESSAGE_LENGTH),
    });
    expect(parseReaderMessage(huge)).toBeNull();
  });
});
