# Heritage Hall Basketball Stats — Two-Person Live Basketball Tracker

Online-ready shared tracker for Heritage Hall Chargers basketball. One operator records the box score; a second operator records coaching stats. A shared room has distinct private role links.

## Deploying

This is a Node.js web service, not a GitHub Pages static site. Deploy on Render or another Node host using `npm install` as build command, `npm start` as start command. Set `NODE_ENV=production`, `DATABASE_URL` to a persistent PostgreSQL connection string, and `ADMIN_SETUP_KEY` to a long, private owner setup secret. Never commit secret values.

**Important:** Render free Postgres expires after 30 days and free web hosting can sleep; do not rely on the free database as permanent season storage. Export backup files regularly. This repository contains no private session data, credentials or invite links.

## Roles

Box-score owner controls the scoreboard, roster, lineups and season data. Coach operator can enter and undo their own coach tracking events but cannot modify the box score. Authorization is via possession of a secret link, NOT email-verified login. Share role links privately. No automatic email is sent.

## Existing data

Keep your original v7/v8 backups. Import existing data from the owner's browser before creating the shared room. Test with a practice game first.

## Film Room

Use Node.js 18 or later. From the extracted site directory, run `node server.js` with no production environment variables and open [Film Room](http://localhost:3000/#film-review) in Chrome. Local testing uses a new development store. No connection to the team's database is needed.

The Film tab replaces the old embedded scanner, reviewer pairing and inbox. Its video tools load on demand. The game picker can use saved game dates, opponents, jersey numbers and DNP information. In a shared box-score session, **Continue previous review** copies that game's saved plays and coverage note into the browser after confirmation. The original remains unchanged. This version does not run an hourly reviewer or accept review submissions.

1. Try the 25-second demo, or select a game and open your own untagged file. Confirm the matchup, uniforms and original timeline.
2. To read a scoreboard, outline each score and the game clock. Check a frame and scan a short section first. Scanning is optional. You can log plays immediately or review while the scan runs.
3. Replay flags and watch the intervening footage. Confirm the actual clock and credits. Scans can miss events or misread digits and do not assign stats. Use a manual flag for an unclear clock.
4. Reopen the same game and unmodified file in the same browser to resume. Browser storage can be cleared. Save a backup for longer-term storage. The video itself is never saved by the app.
5. CSV includes the local log and computed stats. Partial JSON includes only new plays after the saved timestamp. Use the backup to preserve the full review, including scan settings. None of these actions replaces live stats or season data.

Run `node --test test/*.mjs` for the API and stat tests. The optional `python3 test/film-room-browser.py` smoke test uses Python Playwright and Chromium. Set `CHROMIUM` to a browser executable if needed. All tests use synthetic data.
