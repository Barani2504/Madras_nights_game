# Self-Hosted Offline Fonts (`public/fonts/`)

Marina Nights makes **zero** external CDN font requests (no Google Fonts / gstatic).
In `src/index.css`, the UI uses a clean offline fallback stack (`system-ui`, `Nirmala UI`, `Latha`, `Tamil Sangam MN`, `monospace`).

To ship custom typography offline across all OSes, drop licensed `.woff2` files into this folder:
- `Outfit-Variable.woff2` (SIL Open Font License 1.1)
- `BarlowCondensed-Bold.woff2` (SIL Open Font License 1.1)
- `NotoSansTamil-Regular.woff2` (SIL Open Font License 1.1)
- `JetBrainsMono-Regular.woff2` (SIL Open Font License 1.1)

Then add corresponding `@font-face` rules pointing to `/fonts/*.woff2` in `src/index.css`.
Do **not** copy proprietary OS fonts (e.g., Windows `Segoe UI`, `Nirmala UI`) into this repository.
