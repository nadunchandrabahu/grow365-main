import { MAX_MESSAGE_LENGTH, parseReaderMessage } from '@/features/reader/lib/messages';

describe('parseReaderMessage', () => {
  it('accepts the first-content signal the reader injects (task 2.5)', () => {
    expect(parseReaderMessage('{"type":"content"}')).toEqual({ type: 'content' });
    expect(parseReaderMessage('{"type":"content","html":"<p>"}')).toEqual({ type: 'content' });
  });

  it('accepts a tap on the page, for full-screen reading (2026-12-04)', () => {
    expect(parseReaderMessage('{"type":"tap"}')).toEqual({ type: 'tap' });
    expect(parseReaderMessage('{"type":"tap","x":5}')).toEqual({ type: 'tap' });
    expect(parseReaderMessage('{"type":"taps"}')).toBeNull();
  });

  it('accepts whether the Practice section is on screen ("I did it", 6.1f)', () => {
    expect(parseReaderMessage('{"type":"section","practice":true}')).toEqual({
      type: 'section',
      practice: true,
    });
    expect(parseReaderMessage('{"type":"section","practice":false,"top":3}')).toEqual({
      type: 'section',
      practice: false,
    });
    expect(parseReaderMessage('{"type":"section"}')).toBeNull();
    expect(parseReaderMessage('{"type":"section","practice":"yes"}')).toBeNull();
    expect(parseReaderMessage('{"type":"section","practice":1}')).toBeNull();
  });

  it('drops extra fields it was not expecting', () => {
    expect(parseReaderMessage('{"type":"content","token":"abc"}')).toEqual({ type: 'content' });
  });

  it.each([
    ['not JSON', 'hello'],
    ['an unknown type', '{"type":"navigate","url":"https://evil.example"}'],
    // Sent only by the Phase 0 reader spike, removed 2026-12-13: the reader no longer listens.
    ['a scroll depth', '{"type":"scroll","depth":0.42}'],
    [
      'a metrics report',
      '{"type":"metrics","firstContentMs":812,"largestContentMs":null,"transferBytes":1,"resourceCount":3}',
    ],
    ['a JSON array', '[1,2,3]'],
    ['JSON null', 'null'],
    ['an empty string', ''],
  ])('ignores %s', (_label, data) => {
    expect(parseReaderMessage(data)).toBeNull();
  });

  it('ignores oversized messages without parsing them', () => {
    const huge = JSON.stringify({ type: 'content', pad: 'x'.repeat(MAX_MESSAGE_LENGTH) });
    expect(parseReaderMessage(huge)).toBeNull();
  });
});
