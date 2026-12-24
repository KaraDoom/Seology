# Seology

A command-line tool that explains in plain language why a website may not be ranking on Google. For use on sites whose owner has given permission.

Phase 1 (this version) scans a site and saves what it finds. It does not promise rankings, and it says "not checked" when it could not check something.

## Set up on Windows

1. Install Node.js 26 or newer from [nodejs.org](https://nodejs.org).
2. Open **Command Prompt** in this folder. PowerShell can block npm on some computers.
3. Run:

```
npm install
copy .env.example .env
```

4. For mobile speed, get a free key with the "Get a Key" button on [Google's PageSpeed Insights page](https://developers.google.com/speed/docs/insights/v5/get-started) and put it in `.env` after `PAGESPEED_API_KEY=`. Without a key Google often refuses, and speed is then listed as "not checked".

## Use

```
npm run demo                 scan a made-up site on your own computer
npm run new                  add a client by answering questions
npm run scan example-com     scan that client
```

A scan makes about one request per second, so 100 pages take a few minutes.

## Where results go

In `SeologyData` in your user folder, outside this project, so client data cannot reach git:

```
SeologyData\example-com\client.json                   the answers you gave; you can edit this
SeologyData\example-com\scans\<date>\summary.txt      for reading
SeologyData\example-com\scans\<date>\findings.json    every finding with its evidence
```

Each finding is a `problem`, `passed` or `not_checked`. Problems have a severity (critical, high, medium, low), and problems and passes have a confidence.

## What it does and does not do

- Follows robots.txt, stays on the client's domain, slows down when asked, and never tries to get around bot protection.
- Visits up to 100 client pages and 15 pages for each of up to 3 competitors.
- Does not run JavaScript. Pages that are empty without it are listed as "not checked".
- Does not read Google results. You enter rankings you have seen yourself.
- Cannot see Google Business Profile, reviews or links from other sites.
- Competitor gaps and target searches are found by matching words, so treat them as leads.

## For development

`npm test` runs the tests against made-up sites on your own computer. `npm run typecheck` checks the types. The product name is `APP_NAME` in `src/config.ts`.
