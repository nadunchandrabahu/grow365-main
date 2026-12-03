-- Two more themes (2026-12-04, the human's request): Olive and Retro. profiles.theme now accepts
-- them; anything else is still refused. The app's list is THEME_PREFERENCES in src/theme/themes.ts.
alter table public.profiles drop constraint profiles_theme_check;
alter table public.profiles add constraint profiles_theme_check
  check (theme in ('system', 'light', 'cream', 'dark', 'olive', 'retro'));
