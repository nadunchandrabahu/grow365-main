-- Facebook videos in Lou's updates (the human's request, 2026-12-15: "can we make facebook
-- reels/videos/clips also viewable inline?"; SPEC R16). The link-preview function resolves a
-- Facebook link (share links redirect) to the video's numeric id and asks Facebook's embedded
-- player for its shape. The app builds the player address from the id itself, so nothing saved
-- here can point the player anywhere else. Same access as the rest of the row: every signed-in
-- account reads, only the service role writes.
alter table public.link_previews
  add column facebook_video_id text check (facebook_video_id ~ '^[0-9]{1,30}$'),
  add column video_aspect real check (video_aspect between 0.25 and 4),
  add constraint link_previews_facebook_video check (
    (facebook_video_id is null and video_aspect is null)
    or (kind = 'video' and facebook_video_id is not null and video_aspect is not null)
  );

comment on column public.link_previews.facebook_video_id is
  'A Facebook video''s numeric id (link-preview); the app plays it in Facebook''s embedded player.';
comment on column public.link_previews.video_aspect is
  'The Facebook video''s width / height (0.5625 for a vertical reel).';
