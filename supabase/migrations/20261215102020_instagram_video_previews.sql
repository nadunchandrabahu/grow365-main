-- Instagram videos in Lou's updates (the human's request, 2026-12-15: "i also want Instagram reels
-- links to videos to also be played inline"; SPEC R16). The link-preview function follows an
-- Instagram link (share links redirect) to its post and reads Instagram's embed page for it: a
-- video's code and shape are saved. The app builds the embed address from the code itself, so
-- nothing saved here can point the player anywhere else. Same access as the rest of the row:
-- every signed-in account reads, only the service role writes.
alter table public.link_previews
  add column instagram_code text check (instagram_code ~ '^[A-Za-z0-9_-]{5,40}$'),
  drop constraint link_previews_inline_video,
  add constraint link_previews_inline_video check (
    (facebook_video_id is null and clapper_video_url is null and instagram_code is null
      and video_aspect is null)
    or (kind = 'video' and video_aspect is not null
        and num_nonnulls(facebook_video_id, clapper_video_url, instagram_code) = 1)
  );

comment on column public.link_previews.instagram_code is
  'An Instagram video post''s code (link-preview); the app plays it in Instagram''s embed page.';
comment on column public.link_previews.video_aspect is
  'The Facebook, Clapper or Instagram video''s width / height (0.5625 for a vertical reel).';
