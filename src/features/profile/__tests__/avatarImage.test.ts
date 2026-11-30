import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import {
  AVATAR_MAX_BYTES,
  AVATAR_SIZE,
  AvatarImageError,
  DECODE_LIMIT,
  JPEG_QUALITIES,
  base64ToBytes,
  centreSquare,
  prepareAvatar,
} from '@/features/profile/lib/avatarImage';

// The native image work is mocked at the module boundary: each manipulate() call returns a context
// that records its crop and resize, and renders to an image of the size those steps produce.
// saveAsync answers with base64 of a chosen byte length per quality.
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
  ImageManipulator: { manipulate: jest.fn() },
}));

type Rect = { originX: number; originY: number; width: number; height: number };
type Calls = { loads: unknown[][]; crops: Rect[]; resizes: unknown[]; saves: unknown[] };

/** base64 for `length` bytes. */
function base64Of(length: number): string {
  return Buffer.alloc(length, 7).toString('base64');
}

function mockManipulator(
  source: { width: number; height: number },
  sizeForQuality: (compress: number) => number,
): Calls {
  const calls: Calls = { loads: [], crops: [], resizes: [], saves: [] };
  jest.mocked(ImageManipulator.manipulate).mockImplementation(((...args: unknown[]) => {
    calls.loads.push(args);
    const input = args[0];
    let size = typeof input === 'string' ? source : (input as { width: number; height: number });
    const context = {
      crop: (rect: Rect) => {
        calls.crops.push(rect);
        size = { width: rect.width, height: rect.height };
        return context;
      },
      resize: (target: { width: number; height: number }) => {
        calls.resizes.push(target);
        size = target;
        return context;
      },
      renderAsync: async () => ({
        width: size.width,
        height: size.height,
        saveAsync: async (options: { compress: number }) => {
          calls.saves.push(options);
          return {
            uri: `file:///cache/avatar-${options.compress}.jpg`,
            width: size.width,
            height: size.height,
            base64: base64Of(sizeForQuality(options.compress)),
          };
        },
      }),
    };
    return context;
  }) as unknown as typeof ImageManipulator.manipulate);
  return calls;
}

describe('centreSquare', () => {
  it.each([
    [4000, 3000, { originX: 500, originY: 0, width: 3000, height: 3000 }],
    [1080, 1920, { originX: 0, originY: 420, width: 1080, height: 1080 }],
    [512, 512, { originX: 0, originY: 0, width: 512, height: 512 }],
    [101, 100, { originX: 0, originY: 0, width: 100, height: 100 }],
  ])('%i × %i → the largest centred square', (width, height, expected) => {
    expect(centreSquare(width, height)).toEqual(expected);
  });
});

describe('base64ToBytes', () => {
  it('decodes to the exact bytes', () => {
    const bytes = new Uint8Array(base64ToBytes(Buffer.from([0, 1, 254, 255]).toString('base64')));
    expect([...bytes]).toEqual([0, 1, 254, 255]);
  });
});

describe('prepareAvatar (R8: square, 512 px, JPEG, ≤ 1 MB)', () => {
  it('decodes at most 2048 px, crops the centre square, resizes to 512 and saves a JPEG', async () => {
    const calls = mockManipulator({ width: 2048, height: 1536 }, () => 90_000);

    const result = await prepareAvatar('file:///picked.jpg');

    expect(calls.loads[0]).toEqual([
      'file:///picked.jpg',
      { maxWidth: DECODE_LIMIT, maxHeight: DECODE_LIMIT },
    ]);
    expect(calls.crops).toEqual([{ originX: 256, originY: 0, width: 1536, height: 1536 }]);
    expect(calls.resizes).toEqual([{ width: AVATAR_SIZE, height: AVATAR_SIZE }]);
    expect(calls.saves).toEqual([
      { format: SaveFormat.JPEG, compress: JPEG_QUALITIES[0], base64: true },
    ]);
    expect(result.bytes.byteLength).toBe(90_000);
    expect(result.uri).toBe(`file:///cache/avatar-${JPEG_QUALITIES[0]}.jpg`);
  });

  it('steps the quality down until the file fits in 1 MB', async () => {
    const calls = mockManipulator({ width: 800, height: 800 }, (q) =>
      q >= 0.7 ? AVATAR_MAX_BYTES + 1 : AVATAR_MAX_BYTES,
    );

    const result = await prepareAvatar('file:///big.png');

    expect(calls.saves.map((s) => (s as { compress: number }).compress)).toEqual([0.85, 0.7, 0.55]);
    expect(result.bytes.byteLength).toBe(AVATAR_MAX_BYTES);
  });

  it('gives up with TOO_LARGE when even the lowest quality is over 1 MB', async () => {
    const calls = mockManipulator({ width: 800, height: 800 }, () => AVATAR_MAX_BYTES + 1);

    await expect(prepareAvatar('file:///noise.png')).rejects.toMatchObject({ code: 'TOO_LARGE' });
    expect(calls.saves).toHaveLength(JPEG_QUALITIES.length);
  });

  it('reports UNREADABLE when the image cannot be decoded', async () => {
    jest.mocked(ImageManipulator.manipulate).mockImplementation(() => {
      throw new Error('decode failed');
    });

    const error = await prepareAvatar('file:///broken.heic').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AvatarImageError);
    expect(error).toMatchObject({ code: 'UNREADABLE' });
  });
});
