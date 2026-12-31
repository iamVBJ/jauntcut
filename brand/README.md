# The logo

| File | For |
| --- | --- |
| `mark.svg` | the sign alone. **This is the one source** |
| `logo.svg` | the sign and the name, on light |
| `logo-on-dark.svg` | the same, on dark |
| `mark-one-color.svg` | the sign in one colour, for print or a stamp |

The name is drawn as shapes, so no font is needed. Three clips on a timeline, and the playhead: tile `#14232b`, clips white, playhead `#ffcf4a`.

- The app reads `mark.svg` itself. `site/favicon.svg` is a copy of it, as the site is published by itself. `npm run app-test` fails if they differ.
- `site/favicon.ico`, `site/apple-touch-icon.png` and the sign in `site/assets/media/og.jpg` are pictures of it. Make them again if it ever changes,
  and raise the number after `?v=` in the site's pages, or browsers keep the old one.
