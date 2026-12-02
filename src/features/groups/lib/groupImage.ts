import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import {
  AvatarImageError,
  base64ToBytes,
  DECODE_LIMIT,
  JPEG_QUALITIES,
} from '@/features/profile/lib/avatarImage';

/**
 * Turns a picked photo into a group picture (task 6.1c): 16:9, 1280 × 720 px, JPEG, at most 1 MB.
 * One picture serves as the cover (16:9 on the group's screens) and, centre-cropped by the image
 * view, as the square thumbnail in lists.
 *
 * Like avatars (R8): the picker offers the crop, but iOS only crops square and Android lets the
 * person skip it, so the centre 16:9 is taken again here. Photos are decoded at no more than
 * 2048 px, and the JPEG quality steps down until the file fits. Failures are AvatarImageError, so
 * the photo messages are the same as for profile photos.
 */

export const GROUP_IMAGE_WIDTH = 1280;
export const GROUP_IMAGE_HEIGHT = 720;
/** The group-images bucket's limit (1 MB; SPEC §4). */
export const GROUP_IMAGE_MAX_BYTES = 1_048_576;
/** Width over height of the cover. */
export const GROUP_IMAGE_ASPECT = GROUP_IMAGE_WIDTH / GROUP_IMAGE_HEIGHT;

/** The largest centred rectangle of the given aspect (width / height) inside an image. */
export function centreCrop(width: number, height: number, aspect: number = GROUP_IMAGE_ASPECT) {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const cropWidth = Math.max(1, Math.min(w, Math.floor(h * aspect)));
  const cropHeight = Math.max(1, Math.min(h, Math.floor(cropWidth / aspect)));
  return {
    originX: Math.floor((w - cropWidth) / 2),
    originY: Math.floor((h - cropHeight) / 2),
    width: cropWidth,
    height: cropHeight,
  };
}

export type PreparedGroupImage = { bytes: ArrayBuffer; uri: string };

export async function prepareGroupImage(sourceUri: string): Promise<PreparedGroupImage> {
  try {
    const decoded = await ImageManipulator.manipulate(sourceUri, {
      maxWidth: DECODE_LIMIT,
      maxHeight: DECODE_LIMIT,
    }).renderAsync();
    const cover = await ImageManipulator.manipulate(decoded)
      .crop(centreCrop(decoded.width, decoded.height))
      .resize({ width: GROUP_IMAGE_WIDTH, height: GROUP_IMAGE_HEIGHT })
      .renderAsync();

    for (const compress of JPEG_QUALITIES) {
      const saved = await cover.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
      if (!saved.base64) throw new AvatarImageError('UNREADABLE');
      const bytes = base64ToBytes(saved.base64);
      if (bytes.byteLength <= GROUP_IMAGE_MAX_BYTES) return { bytes, uri: saved.uri };
    }
    throw new AvatarImageError('TOO_LARGE');
  } catch (error) {
    if (error instanceof AvatarImageError) throw error;
    throw new AvatarImageError('UNREADABLE');
  }
}
