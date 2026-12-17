-- Three more themes (6.1am, 2026-12-17, the human's pictures): Sage, Starlight and Vineyard.
-- profiles.theme now accepts them; anything else is still refused. The app's list is
-- THEME_PREFERENCES in src/theme/themes.ts.
alter table public.profiles drop constraint profiles_theme_check;
alter table public.profiles add constraint profiles_theme_check
  check (theme in ('system', 'light', 'cream', 'dark', 'olive', 'retro', 'sage', 'starlight', 'vineyard'));
