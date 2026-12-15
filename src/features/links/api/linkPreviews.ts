import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';

import { useAuth } from '@/features/auth/components/AuthProvider';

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

const PreviewSchema = z.object({
  url: z.string(),
  kind: z.enum(['page', 'video']),
  title: z.string().nullable(),
  description: z.string().nullable(),
  imageUrl: z.string().nullable(),
  siteName: z.string().nullable(),
});
export type LinkPreview = z.infer<typeof PreviewSchema>;

const RowSchema = z.object({
  url: z.string(),
  kind: z.enum(['page', 'video']),
  title: z.string().nullable(),
  description: z.string().nullable(),
  image_url: z.string().nullable(),
  site_name: z.string().nullable(),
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
        .select('url, kind, title, description, image_url, site_name')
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
      };
    },
    enabled: url !== null,
    staleTime: 60 * 60 * 1000,
  });
}

/**
 * A poster writing an update: has the server read the link and save its preview, then shows it.
 * The answer also fills the readers' cache, so the post shows its card straight away.
 */
export function useFetchLinkPreview(url: string | null) {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: linksKeys.fetch(url ?? ''),
    queryFn: async (): Promise<LinkPreview | null> => {
      const { data, error } = await client.functions.invoke('link-preview', {
        method: 'POST',
        body: { url },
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
