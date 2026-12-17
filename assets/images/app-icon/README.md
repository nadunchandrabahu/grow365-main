# Grow365 app icon

Lou's design (supplied 2026-12-17 as a low-resolution PNG): the digits 3, 6 and 5 stacked in white on the left, a glass water drop on the right, on a sky-to-ocean blue ground. Redrawn here as vectors with the same layout and colours.

- `source/*.svg`: the vector artwork. `grow365-icon.svg` is the full icon. The others are the Android adaptive layers (`mark`, `background`, `monochrome`), the rounded `tile` (splash and favicon) and the white `notification` drop.
- `*.png`: the exports that `app.config.ts`, the Welcome screen and the study opening screen use.

Everything here is made by `scripts/make-icons.cjs`. Change the script, not the files, then run it (see the script's header for the two render packages it needs).

The digits are Nunito ExtraBold (SIL Open Font License 1.1), converted to outlines, so the SVGs need no font installed. The licence allows this use in a logo.
