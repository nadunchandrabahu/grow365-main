-- Clapper videos in Lou's updates (the human's request, 2026-12-15: "i also want links from the
-- platform ClapperApp … i want these links to play natively through the app as well"; SPEC R16).
-- A Clapper video page names its video file (og:video, an .mp4 on Clapper's own myclapper.com
-- servers); the link-preview function saves that address and the video's shape, and the app plays
-- the file in a plain video player. Only an https .mp4 on myclapper.com may be saved, so nothing
-- here can point the player anywhere else. Same access as the rest of the row: every signed-in
-- account reads, only the service role writes.
alter table public.link_previews
  add column clapper_video_url text check (
    char_length(clapper_video_url) <= 2048
    and clapper_video_url ~ '^https://[a-z0-9-]+\.myclapper\.com/[A-Za-z0-9_./-]+\.mp4$'
    and clapper_video_url !~ '\.\.'
  ),
  drop constraint link_previews_facebook_video,
  -- A video that plays in the app is one of the two, with its shape; anything else has neither.
  add constraint link_previews_inline_video check (
    (facebook_video_id is null and clapper_video_url is null and video_aspect is null)
    or (
      kind = 'video'
      and video_aspect is not null
      and num_nonnulls(facebook_video_id, clapper_video_url) = 1
    )
  );

comment on column public.link_previews.clapper_video_url is
  'A Clapper video''s .mp4 on myclapper.com (link-preview, from og:video); the app plays it inline.';
comment on column public.link_previews.video_aspect is
  'The Facebook or Clapper video''s width / height (0.5625 for a vertical reel).';
