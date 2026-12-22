# HackerTube

A personal daily edition of videos, posts and articles from a short list of people. The site is in `docs/` and has no build step.

- See it locally: `python3 -m http.server 8137 --directory docs`, then open http://localhost:8137
- Refresh it: `python3 scripts/update.py` (add `--help` for more), or ask Claude Code to run the `hackertube-update` skill
- After changing `app.js`, `style.css` or `tokens.css`, change that file's `?v=` in `docs/index.html`. Phones keep old files for 10 minutes without it
- Who it follows: `data/sources.json`

Every item links to or embeds the original. All rights stay with the people who made them. Not connected to hackertube.org.

Fonts: Frank Ruhl Libre and Schibsted Grotesk, both under the SIL Open Font License.
