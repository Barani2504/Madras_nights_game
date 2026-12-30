# Bundled Fonts (SIL Open Font License 1.1)

Place these four `.ttf` files (and their `OFL.txt` licence files) in this directory so Godot renders exact Marina Nights typography offline and in browser exports:

1. `BarlowCondensed-Bold.ttf` — Titles & Display headers (Google Fonts, SIL OFL 1.1)
2. `Outfit-Regular.ttf` — Body & UI copy (Google Fonts, SIL OFL 1.1)
3. `NotoSansTamil-Regular.ttf` — Tamil script fallback (Google Fonts, SIL OFL 1.1)
4. `JetBrainsMono-Medium.ttf` — Numbers, cash, speed, clock & timers (JetBrains, SIL OFL 1.1)

Until those `.ttf` files are placed here, `res://ui/theme/marina_theme.gd` falls back cleanly to `SystemFont` (with Tamil fallback) so the project opens and runs without errors.
