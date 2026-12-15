// link-preview entry point: wires the real session check, database and fetch into the pure handler
// (handler.ts). `@supabase/server` verifies the caller's JWT (auth mode 'user') and provides an
// admin client built from the project's secret key, which the platform injects.
import { createSupabaseContext } from 'npm:@supabase/server@1.9.2';

import { createLinkPreviewHandler, type Preview } from './handler.ts';

type Row = {
  url: string;
  kind: 'page' | 'video';
  title: string | null;
  description: string | null;
  image_url: string | null;
  site_name: string | null;
  facebook_video_id: string | null;
  clapper_video_url: string | null;
  instagram_code: string | null;
  video_aspect: number | null;
};

const COLUMNS =
  'url, kind, title, description, image_url, site_name, facebook_video_id, clapper_video_url, instagram_code, video_aspect';

function fromRow(row: Row): Preview {
  return {
    url: row.url,
    kind: row.kind,
    title: row.title,
    description: row.description,
    imageUrl: row.image_url,
    siteName: row.site_name,
    ...(row.facebook_video_id !== null && row.video_aspect !== null
      ? { facebookVideoId: row.facebook_video_id, videoAspect: row.video_aspect }
      : {}),
    ...(row.clapper_video_url !== null && row.video_aspect !== null
      ? { clapperVideoUrl: row.clapper_video_url, videoAspect: row.video_aspect }
      : {}),
    ...(row.instagram_code !== null && row.video_aspect !== null
      ? { instagramCode: row.instagram_code, videoAspect: row.video_aspect }
      : {}),
  };
}

const handler = createLinkPreviewHandler({
  authenticate: async (request) => {
    const { data: ctx, error } = await createSupabaseContext(request, { auth: 'user' });
    if (error !== null || ctx.userClaims === null) return null;
    const admin = ctx.supabaseAdmin;
    const userId = ctx.userClaims.id;
    return {
      userId,
      // group_posters holds only Lou's updates' posters (a trigger refuses other groups).
      isPoster: async () => {
        const { data, error: readError } = await admin
          .from('group_posters')
          .select('user_id')
          .eq('user_id', userId)
          .limit(1);
        if (readError !== null || data === null) throw new Error('LOOKUP_FAILED');
        return data.length > 0;
      },
      cached: async (url, since) => {
        const { data, error: readError } = await admin
          .from('link_previews')
          .select(COLUMNS)
          .eq('url', url)
          .gte('fetched_at', since.toISOString())
          .maybeSingle();
        if (readError !== null) throw new Error('LOOKUP_FAILED');
        return data === null ? null : fromRow(data as Row);
      },
      save: async (preview) => {
        const { error: saveError } = await admin.from('link_previews').upsert({
          url: preview.url,
          kind: preview.kind,
          title: preview.title,
          description: preview.description,
          image_url: preview.imageUrl,
          site_name: preview.siteName,
          facebook_video_id: preview.facebookVideoId ?? null,
          clapper_video_url: preview.clapperVideoUrl ?? null,
          instagram_code: preview.instagramCode ?? null,
          video_aspect: preview.videoAspect ?? null,
          fetched_at: new Date().toISOString(),
        });
        if (saveError !== null) throw new Error('SAVE_FAILED');
      },
    };
  },
  fetch,
  now: () => new Date(),
});

Deno.serve(handler);
