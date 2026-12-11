# Heritage Hall Basketball Stats — Two-Person Live Basketball Tracker

Online-ready shared tracker for Heritage Hall Chargers basketball. One operator records the box score; a second operator records coaching stats. A shared room has distinct private role links.

## Deploying

This is a Node.js web service, not a GitHub Pages static site. Deploy on Render or another Node host using `npm install` as build command, `npm start` as start command. Set `NODE_ENV=production`, `DATABASE_URL` to a persistent PostgreSQL connection string, and `ADMIN_SETUP_KEY` to a long, private owner setup secret. Never commit secret values.

**Important:** Render free Postgres expires after 30 days and free web hosting can sleep; do not rely on the free database as permanent season storage. Export backup files regularly. This repository contains no private session data, credentials or invite links.

## Roles

Box-score owner controls the scoreboard, roster, lineups and season data. Coach operator can enter and undo their own coach tracking events but cannot modify the box score. Authorization is via possession of a secret link, NOT email-verified login. Share role links privately. No automatic email is sent.

## Existing data

Keep your original v7/v8 backups. Import existing data from the owner's browser before creating the shared room. Test with a practice game first.
