import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import {
  centreCrop,
  GROUP_IMAGE_HEIGHT,
  GROUP_IMAGE_MAX_BYTES,
  GROUP_IMAGE_WIDTH,
  prepareGroupImage,
} from '@/features/groups/lib/groupImage';
import { AvatarImageError, DECODE_LIMIT } from '@/features/profile/lib/avatarImage';

// Task 6.1c: preparing a group picture. The native image work is mocked at the module boundary,
// as in avatarImage.test.ts: each manipulate() records its crop and resize, and saveAsync answers
// with base64 of a chosen byte length per quality.
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
  ImageManipulator: { manipulate: jest.fn() },
}));

type Rect = { originX: number; originY: number; width: number; height: number };

function mockManipulator(
  source: { width: number; height: number },
  sizeForQuality: (compress: number) => number,
) {
  const calls = {
    loads: [] as unknown[][],
    crops: [] as Rect[],
    resizes: [] as unknown[],
    saves: [] as { compress: number; format: string }[],
  };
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
        saveAsync: async (options: { compress: number; format: string }) => {
          calls.saves.push(options);
          return {
            uri: `file:///cache/group-${options.compress}.jpg`,
            base64: Buffer.alloc(sizeForQuality(options.compress), 7).toString('base64'),
          };
        },
      }),
    };
    return context;
  }) as unknown as typeof ImageManipulator.manipulate);
  return calls;
}

describe('centreCrop (16:9)', () => {
  it.each([
    // A landscape photo wider than 16:9 loses its sides.
    [4000, 1500, { originX: 667, originY: 0, width: 2666, height: 1499 }],
    // A 4:3 photo loses its top and bottom.
    [4000, 3000, { originX: 0, originY: 375, width: 4000, height: 2250 }],
    // A portrait photo keeps its full width.
    [1080, 1920, { originX: 0, originY: 656, width: 1080, height: 607 }],
    // Already 16:9.
    [1280, 720, { originX: 0, originY: 0, width: 1280, height: 720 }],
    // A square from the iOS crop.
    [2048, 2048, { originX: 0, originY: 448, width: 2048, height: 1152 }],
  ])('%i × %i → the largest centred 16:9 rectangle', (width, height, expected) => {
    expect(centreCrop(width, height)).toEqual(expected);
  });

  it('never returns an empty rectangle', () => {
    expect(centreCrop(1, 1)).toEqual({ originX: 0, originY: 0, width: 1, height: 1 });
  });
});

describe('prepareGroupImage', () => {
  beforeEach(() => jest.mocked(ImageManipulator.manipulate).mockReset());

  it('decodes at most 2048 px, crops the centre 16:9, resizes to 1280 × 720 and saves JPEG', async () => {
    const calls = mockManipulator({ width: 4000, height: 3000 }, () => 200_000);

    const prepared = await prepareGroupImage('file:///picked.jpg');

    expect(calls.loads[0]).toEqual([
      'file:///picked.jpg',
      { maxWidth: DECODE_LIMIT, maxHeight: DECODE_LIMIT },
    ]);
    expect(calls.crops).toHaveLength(1);
    expect(calls.resizes).toEqual([{ width: GROUP_IMAGE_WIDTH, height: GROUP_IMAGE_HEIGHT }]);
    expect(calls.saves).toEqual([
      expect.objectContaining({ format: SaveFormat.JPEG, compress: 0.85 }),
    ]);
    expect(prepared.bytes.byteLength).toBe(200_000);
    expect(prepared.uri).toBe('file:///cache/group-0.85.jpg');
  });

  it('steps the quality down until the file fits 1 MB', async () => {
    const calls = mockManipulator({ width: 1280, height: 720 }, (q) =>
      q > 0.6 ? GROUP_IMAGE_MAX_BYTES + 1 : GROUP_IMAGE_MAX_BYTES,
    );

    const prepared = await prepareGroupImage('file:///picked.jpg');

    expect(calls.saves.map((s) => s.compress)).toEqual([0.85, 0.7, 0.55]);
    expect(prepared.bytes.byteLength).toBe(GROUP_IMAGE_MAX_BYTES);
  });

  it('gives up with TOO_LARGE when even the lowest quality is too big', async () => {
    mockManipulator({ width: 1280, height: 720 }, () => GROUP_IMAGE_MAX_BYTES + 1);
    await expect(prepareGroupImage('file:///picked.jpg')).rejects.toEqual(
      new AvatarImageError('TOO_LARGE'),
    );
  });

  it('turns any native failure into UNREADABLE', async () => {
    jest.mocked(ImageManipulator.manipulate).mockImplementation(() => {
      throw new Error('decode failed');
    });
    await expect(prepareGroupImage('file:///broken.heic')).rejects.toMatchObject({
      name: 'AvatarImageError',
      code: 'UNREADABLE',
    });
  });
});
