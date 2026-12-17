# Grow365 app icon

Lou's design: the digits 3, 6 and 5 stacked in white on the left and a glass water drop on the right, on a sky-to-ocean blue rounded tile. Lou supplied it on 2026-12-17 as `new-icon.svg` (a Pixelmator export wrapping one 1548 × 1553 picture), and the human asked for this exact icon everywhere, so it is used as is, not redrawn.

- `source/grow365-icon.svg`: Lou's file, byte for byte. The only input.
- `*.png`: the exports that `app.config.ts`, the Welcome screen and the study opening screen use.

Everything here is made by `scripts/make-icons.cjs` from Lou's file. Change the script, not the PNGs, then run it (see the script's header for the two render packages it needs).

What the script adds, and why:
- The square icons (`icon.png` for iOS, `logo.png` in the app) fill Lou's rounded corners with the artwork's own blue ground (a smooth fit of the picture's background). iOS (22.4 %) and the app's screens (25 % and more) round more than Lou's tile (20.7 %), so the fill never shows.
- Android's adaptive icon: Lou's picture at 61 % of the canvas, so all of it shows in the launcher's circle, fading at its edges into a background layer that continues the same fitted blue.
- The Android monochrome (themed) icon and the notification icon are silhouettes traced from Lou's digits and drop; the notification icon is the drop alone (digits would be unreadable in the status bar).
- The splash and the favicon are Lou's rounded tile as it is.
