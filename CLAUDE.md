# Sala de escuta

Spotify listening room: a panel that runs on the owner's PC (Windows), shared with up to 4 friends.
Sensations (songs at a measured BPM), Discover (roulette, rabbit hole), New releases, and favorites
that rebuild themselves. Open source (MIT): each person self-hosts, because Spotify's Development
Mode caps an app at 5 users. Open work is in `TODO.md`.

## Working with the owner

- Talk to the user in Brazilian Portuguese. Code, comments, docs and commit messages are in English.
- The panel is bilingual (pt/en). Every text a person sees goes through `t()`.

## Commands

```powershell
python -m unittest discover -s tests       # all tests (fakes only; never hits Spotify)
python -m spotify_assistant ui             # the panel at http://127.0.0.1:8888
python -m spotify_assistant refresh        # rebuild favorites that are due (the panel does it by itself)
```

The owner's room runs on a Linux server (Oracle Cloud, `docs/oracle-cloud.md`) as the systemd service
`sala-de-escuta`, published with Tailscale Funnel; the PC's scheduled task `Sala de escuta - painel` is
disabled and the PC has no `data/` (the task `Sala de escuta - backup` copies the server's into
`%USERPROFILE%\sala-backup` daily). After pushing, update the server over SSH with
`bash ~/sala-de-escuta/scripts/install-linux.sh` (pulls and restarts). Never run the panel on the PC
with a copy of the server's `data/` while the server is up: both would refresh the same Spotify tokens.
Static files are read from disk on each request (images are cached by browsers for 7 days; bump the
`?v=` on image URLs when an image changes).

## Map

- `dashboard.py`: HTTP server, routes, per-person state (`Profile`), discoveries, favorites and the scheduler thread.
- `discovery.py`: Sensations, roulette, rabbit hole, new releases; Deezer → Spotify matching by ISRC.
- `artists.py` / `musicbrainz.py`: the Artists search (band members and their Spotify profiles from MusicBrainz).
- `social.py`: Friends (opt-in): recently played history, affinity, matches; who may use it (data/room.json).
  Never expose a non-member's data, and never what a member played alone (only matches show songs).
- `achievements.py` / `medal_rules.py` / `monthly.py`: Achievements (opt-in inside Friends): each person's medals in
  `data/users/<id>/achievements.json`, the closed months in `data/achievements.json`, worked out by the collector loop
  (plays, Last.fm listeners, artist fans in `data/fans-cache.json`, matches). `medals.py` and `medal_names.py` are the
  catalog: spoilers the owner chose not to read; don't name medals to the owner, in commits or in docs.
  `medal_names.py` is generated from the catalog by `scripts/make_medal_names.py` (`python scripts/make_medal_names.py`):
  regenerate it after every catalog edit.
- `reviews.py`: album reviews (`data/users/<id>/reviews.json`); private ones never reach anyone else.
- `favorites.py`: `data/users/<id>/favorites.json` (curated, discovery with recipe + frequency, or pinned) and `recent.json`.
- `api.py`: Spotify client with a request gate and persisted pauses (`data/spotify-pauses.json`).
- `lastfm.py`: Last.fm client and its 30-day cache (`data/lastfm-cache.json`): song listeners for the discoveries'
  filter, similar tracks for the rabbit hole from a song, and a song's tags and summary. Optional: only with
  `LASTFM_API_KEY` in `.env`.
- `lyrics.py`: lyrics of the song playing from LRCLIB (no key; strict rate limit), one file per track in `data/lyrics/`.
  The song panel also shows credits from `musicbrainz.py` (by ISRC).
- `i18n.py`: server messages; `static/i18n.js`: browser texts (a JSON object after `const STRINGS =`).
- `playlists.py` / `curation.py`: the owner's curated playlists from `playlists.json`.
- `static/*.js` (besides `i18n.js`): the front end, split by screen (`core`, `playlists`, `hunt`, `friends`, `achievements`, `artists`, `home`, `roulette`, `keep`, `tour`, `lyrics`, `player`; `app.js` starts it). Plain scripts sharing one global scope, loaded in the order of `index.html` (no build step, no framework). A new file must be added to `index.html` and `app.js` must stay last.

## Rules

- Python 3.12 standard library only (`miniaudio` is the one optional dependency). Ask before adding packages.
- New text: add the key to **both** languages in `i18n.py` and/or `static/i18n.js` (keep it valid JSON).
  `tests/test_i18n.py` checks parity, placeholders and that used keys exist; keys built at runtime
  (template strings) must be listed in that test.
- Never mention Deezer in the UI. Never add Spotify logos to the app's branding. Last.fm is credited (text and a link,
  no logo) wherever its numbers show: its terms require it.
- Keep the religious-content filter (`RELIGIOUS_WORDS`) and per-person blocked artists working everywhere.
- Each person's data stays private: friends never see the owner's curation or each other's playlists.
- Achievements: participants see each other's medals and the song behind each one; nothing for non-participants; a
  medal nobody has earned never reaches the browser, and only whoever earned a medal sees how.
- Spotify rate limits are serious: a burst of searches once paused search for ~20 hours, and one big band
  in Artists (~36 requests in 9 s) paused `/artists` for ~23 hours. Artists still reads everything (every
  old release and feature), but `/artists` calls go 2 s apart and each list is saved page by page in
  `data/artists-cache.json`: a pause resumes where it stopped, and later searches only read what's new.
  Don't run real discoveries in loops while debugging; use the fakes in `tests/` and mocked data in the browser.
- Never commit `.env`, `data/` or `playlists.json` (the repo ships `playlists.example.json`). Before a
  commit, check the staged diff for the Client ID, tokens, the Tailscale address and the owner's Spotify id.
- Commits use the GitHub noreply e-mail already set in the local git config.

## Checking the UI

Headless Chrome through the DevTools Protocol (Node script, not in the repo): emulate desktop and
phone sizes, set the `sala` session cookie and `localStorage` (`lang`, `tour-seen`), take screenshots,
and collect console errors. Reach the server's panel through an SSH tunnel
(`ssh -L 8888:127.0.0.1:8888 <server>`, then use http://127.0.0.1:8888). Create the session on the
server with `accounts.Sessions().create(config.owner_id())` (run with `~/sala-de-escuta/.venv/bin/python`)
**before** `sudo systemctl restart sala-de-escuta` (sessions are loaded at startup) and end it afterwards. Mock discoveries
by setting `state.hunt` with `Runtime.evaluate` and calling `renderHunt()`; never click buttons that
create or change playlists on the real account.

## Environment notes

- Windows; bash heredocs with Python triple-quoted strings break. Write patch scripts to the
  scratchpad with the Write tool and run them with `python -I`.
- Static files are served only from the top level of `static/`, with the suffixes in `CONTENT_TYPES`.
