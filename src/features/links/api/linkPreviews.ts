import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';
import {
  clapperVideoId,
  fetchClapperDetails,
  isClapperVideoFile,
} from '@/features/links/lib/clapper';

/**
 * Link previews (SPEC R16, the human's request, 2026-12-15). In Lou's updates a link to a web page
 * shows a card from link_previews, which the link-preview function fills while a poster writes.
 * Readers only read the table; nobody's phone fetches the page.
 */
export const linksKeys = {
  all: ['links'] as const,
  preview: (url: string) => [...linksKeys.all, 'preview', url] as const,
  fetch: (url: string) => [...linksKeys.all, 'fetch', url] as const,
};

const INSTAGRAM_CODE = /^[A-Za-z0-9_-]{5,40}$/;

const PreviewSchema = z.object({
  url: z.string(),
  kind: z.enum(['page', 'video']),
  title: z.string().nullable(),
  description: z.string().nullable(),
  imageUrl: z.string().nullable(),
  siteName: z.string().nullable(),
  /** A Facebook video (2026-12-15): its numeric id and width / height. */
  facebookVideoId: z
    .string()
    .regex(/^[0-9]{1,30}$/)
    .optional(),
  /**
   * A Clapper video (2026-12-15): its .mp4 on myclapper.com, checked again here (clapper.ts). Any
   * other address is dropped, and the link gets an ordinary card.
   */
  clapperVideoUrl: z.string().refine(isClapperVideoFile).optional().catch(undefined),
  /**
   * An Instagram video (2026-12-15): its post's code (instagram.ts builds the embed from it). Any
   * other value is dropped, and the link gets an ordinary card.
   */
  instagramCode: z.string().regex(INSTAGRAM_CODE).optional().catch(undefined),
  /** A Facebook, Clapper or Instagram video's width / height. */
  videoAspect: z.number().min(0.25).max(4).optional(),
});
export type LinkPreview = z.infer<typeof PreviewSchema>;

const RowSchema = z.object({
  url: z.string(),
  kind: z.enum(['page', 'video']),
  title: z.string().nullable(),
  description: z.string().nullable(),
  image_url: z.string().nullable(),
  site_name: z.string().nullable(),
  facebook_video_id: z
    .string()
    .regex(/^[0-9]{1,30}$/)
    .nullish(),
  clapper_video_url: z.string().refine(isClapperVideoFile).nullish().catch(null),
  instagram_code: z.string().regex(INSTAGRAM_CODE).nullish().catch(null),
  video_aspect: z.number().min(0.25).max(4).nullish(),
});

const FunctionResult = z.object({ preview: PreviewSchema.nullable() });

/** The saved preview of a link, or null when there's none (yet). */
export function useLinkPreview(url: string | null) {
  const { client } = useAuth();
  return useQuery({
    queryKey: linksKeys.preview(url ?? ''),
    queryFn: async (): Promise<LinkPreview | null> => {
      const { data, error } = await client
        .from('link_previews')
        .select(
          'url, kind, title, description, image_url, site_name, facebook_video_id, clapper_video_url, instagram_code, video_aspect',
        )
        .eq('url', url ?? '')
        .maybeSingle();
      if (error) throw error;
      if (data === null) return null;
      const row = RowSchema.parse(data);
      return {
        url: row.url,
        kind: row.kind,
        title: row.title,
        description: row.description,
        imageUrl: row.image_url,
        siteName: row.site_name,
        ...(row.facebook_video_id != null && row.video_aspect != null
          ? { facebookVideoId: row.facebook_video_id, videoAspect: row.video_aspect }
          : {}),
        ...(row.clapper_video_url != null && row.video_aspect != null
          ? { clapperVideoUrl: row.clapper_video_url, videoAspect: row.video_aspect }
          : {}),
        ...(row.instagram_code != null && row.video_aspect != null
          ? { instagramCode: row.instagram_code, videoAspect: row.video_aspect }
          : {}),
      };
    },
    enabled: url !== null,
    staleTime: 60 * 60 * 1000,
  });
}

/**
 * A poster writing an update: has the server read the link and save its preview, then shows it.
 * The answer also fills the readers' cache, so the post shows its card straight away.
 *
 * A Clapper link (2026-12-15) is read here first: Clapper's site refuses the server but answers
 * phones, so the poster's phone reads Clapper's page for the video and sends what it says along
 * with the link; link-preview checks it all before saving. Readers' phones never fetch the page.
 */
export function useFetchLinkPreview(url: string | null) {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: linksKeys.fetch(url ?? ''),
    queryFn: async (): Promise<LinkPreview | null> => {
      const clapperId = url === null ? null : clapperVideoId(url);
      const clapper = clapperId === null ? null : await fetchClapperDetails(clapperId);
      const { data, error } = await client.functions.invoke('link-preview', {
        method: 'POST',
        body: clapper === null ? { url } : { url, clapper },
      });
      if (error) throw error;
      const { preview } = FunctionResult.parse(data);
      if (url !== null) queryClient.setQueryData(linksKeys.preview(url), preview);
      return preview;
    },
    enabled: url !== null,
    staleTime: Infinity,
    retry: false,
  });
}
