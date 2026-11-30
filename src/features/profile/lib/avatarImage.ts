import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/**
 * Turns a picked photo into the avatar R8 asks for: square, 512 × 512 px, JPEG, at most 1 MB.
 *
 * The picker already offers a square crop (`allowsEditing` with a 1:1 aspect), but iOS sometimes
 * reports the wrong crop rectangle and Android lets the person skip it, so the centre square is
 * taken again here. Large camera photos are decoded at no more than 2048 px so they never sit in
 * memory at full size. The JPEG quality steps down until the file fits; a 512 px JPEG is normally
 * 40–150 KB, so the first step almost always does.
 */

export const AVATAR_SIZE = 512;
/** The avatars bucket's limit (1 MB; SPEC §4). */
export const AVATAR_MAX_BYTES = 1_048_576;
/** Decode no larger than this before cropping. */
export const DECODE_LIMIT = 2048;
/** JPEG qualities tried in order until the file fits. */
export const JPEG_QUALITIES = [0.85, 0.7, 0.55, 0.4] as const;

export type PreparedAvatar = {
  /** The JPEG's bytes, ready to upload. */
  bytes: ArrayBuffer;
  /** A local file of the same image, for showing it straight away. */
  uri: string;
};

export class AvatarImageError extends Error {
  constructor(public readonly code: 'TOO_LARGE' | 'UNREADABLE') {
    super(code);
    this.name = 'AvatarImageError';
  }
}

/** The largest centred square inside a width × height image. */
export function centreSquare(width: number, height: number) {
  const side = Math.max(1, Math.floor(Math.min(width, height)));
  return {
    originX: Math.max(0, Math.floor((width - side) / 2)),
    originY: Math.max(0, Math.floor((height - side) / 2)),
    width: side,
    height: side,
  };
}

/** Base64 (as the manipulator returns it) to raw bytes, without a native module. */
export function base64ToBytes(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export async function prepareAvatar(sourceUri: string): Promise<PreparedAvatar> {
  try {
    const decoded = await ImageManipulator.manipulate(sourceUri, {
      maxWidth: DECODE_LIMIT,
      maxHeight: DECODE_LIMIT,
    }).renderAsync();
    const square = await ImageManipulator.manipulate(decoded)
      .crop(centreSquare(decoded.width, decoded.height))
      .resize({ width: AVATAR_SIZE, height: AVATAR_SIZE })
      .renderAsync();

    for (const compress of JPEG_QUALITIES) {
      const saved = await square.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
      if (!saved.base64) throw new AvatarImageError('UNREADABLE');
      const bytes = base64ToBytes(saved.base64);
      if (bytes.byteLength <= AVATAR_MAX_BYTES) return { bytes, uri: saved.uri };
    }
    throw new AvatarImageError('TOO_LARGE');
  } catch (error) {
    if (error instanceof AvatarImageError) throw error;
    throw new AvatarImageError('UNREADABLE');
  }
}
