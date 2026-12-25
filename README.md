# Seology

A private web app that explains in plain language why a website may not be ranking on Google, and prepares fixes when you have the site's GitHub repository. For sites whose owner has given permission. One person logs in.

It never promises rankings, and it says "not checked" when it could not check something.

## Start it on Windows

1. Install Node.js 26 or newer from [nodejs.org](https://nodejs.org). For fixes, also install [Git](https://git-scm.com).
2. Double-click `start.cmd`.
3. Open http://localhost:4000 and enter the setup code from the window, then choose a password.

On a Mac or Linux: `npm install`, then `npm start`. To look around first with made-up clients, run `npm run demo`.

Add keys under **Settings**. All are optional:

| Key | For | Without it |
| --- | --- | --- |
| PageSpeed Insights (free) | Mobile speed | Google often refuses, and speed is "not checked" |
| Gemini (free) | AI wording in reports | Reports use the built-in wording |
| GitHub | Private repositories, opening pull requests | Uses this computer's Git login, and gives you a link to open the pull request yourself |

## Run it on Vercel

Vercel's free plan is for personal, non-commercial use. Client work needs Pro.

1. In Vercel, import this repository. The settings come from `vercel.json`.
2. Open the project's **Storage** tab, create a **Blob** store with **Private** access and connect it to the project. The access cannot be changed later.
3. Under **Settings**, **Environment Variables**, add `SETUP_CODE` with a long random text. Add `PAGESPEED_API_KEY` and `GEMINI_API_KEY` if you have them.
4. Under **Deployments**, redeploy the latest one. Open the site and choose your password with the setup code.

What is different there:

- **Fixes do not work.** They need Git and room to build the client's site.
- Vercel ends work after 5 minutes, so a scan stops in time and lists what it did not get to. Large or slow sites are read in part.
- Uploads are limited to about 4.5 MB at once.
- Client data is kept in the project's Blob store. It does not move to your PC or VPS by itself. The free plan allows 2,000 writes and lists a month. Going over blocks the storage for 30 days.

## Try it on Netlify

1. In Netlify, import this repository and choose the branch to deploy. The settings come from `netlify.toml`.
2. Under Environment variables, add `SETUP_CODE` with a long random text. Add `PAGESPEED_API_KEY` and `GEMINI_API_KEY` if you have them.
3. Deploy, open the site, and choose your password with the setup code.

What is different there:

- **Fixes do not work.** They need Git and room to build the client's site.
- A scan reads up to 50 pages instead of 100, because Netlify stops background work after 15 minutes. A slow site can still be cut off.
- Uploads are limited to about 4.5 MB at once.
- Client data is kept in that site's Netlify Blobs. It does not move to your PC or VPS by itself.

## Run it on a VPS

Use a server with at least 2 GB of memory, because fixes build the client's site. Install Node.js 26, Git and [Caddy](https://caddyserver.com), and create a user for the app:

```
sudo useradd --create-home seology
sudo -iu seology git clone https://github.com/KaraDoom/Seology.git app
sudo -iu seology sh -c 'cd app && npm ci --omit=dev && cp .env.example .env'
```

Set `TRUST_PROXY=1` in `/home/seology/app/.env`. Create `/etc/systemd/system/seology.service`:

```
[Unit]
After=network-online.target

[Service]
User=seology
WorkingDirectory=/home/seology/app
ExecStart=/usr/bin/env node src/web/server.ts
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Put this in `/etc/caddy/Caddyfile`, with your own domain. Caddy gets the HTTPS certificate:

```
seo.example.com {
	reverse_proxy 127.0.0.1:4000
}
```

Then run `sudo systemctl enable --now seology`, `sudo systemctl reload caddy`, and `sudo journalctl -u seology` to see the setup code. Back up `/home/seology/SeologyData`.

## Reports and AI

Reports are drafts until you approve them. Print them, or save them as PDF from the print window.

Gemini only gets findings from the public scan. Emails, phone numbers, addresses, the site's name and the private words you list are taken out first. Search Console, Analytics and Ads data is never sent. Every answer is checked: a claim without a matching finding, a promise or a stated certainty is thrown out.

On Gemini's free tier, Google may use what it receives to improve its products, and people may read it. To move to the paid tier, turn on billing for the same key at Google. Nothing changes in the app.

[Google's terms](https://ai.google.dev/gemini-api/terms) require the paid tier for apps offered to users in the UK, EU and Switzerland. Here only you use the app and clients get a finished report, so the rule does not seem to apply. That is a reading of the terms, not legal advice. Turn on billing before you let clients there log in, and tell clients that Google processes the scan findings.

## Fixes

For Next.js sites with Next.js at the top of the repository. Titles, descriptions and canonicals need the App Router.

You choose a finding and give any missing facts. The app makes the change on its own branch in a local copy, builds and tests the site, and shows the difference. Only when you approve does it send that branch to GitHub and open a pull request. It never changes the main branch, merges or deploys.

**Only use it on repositories you trust.** Building a site runs that site's code on your computer or server. Your keys are not handed to it, but it runs as your user and could read your files.

After a fix is live, scan again and open "Compare with an earlier scan".

## Where data is kept

In `SeologyData` in your user folder, outside this project, so it cannot reach git. Deleting a client under **Details** removes everything kept about it.

## Limits

- Does not run JavaScript. Pages that are empty without it are "not checked".
- Does not read Google results. You enter rankings you have seen yourself.
- Cannot see Google Business Profile, reviews or links from other sites, which often matter a lot for local businesses.
- Competitor gaps and target searches are found by matching words, so treat them as leads.

## For development

`npm test` runs the tests against made-up sites on your own computer. `npm run typecheck` checks the types. The product name is `APP_NAME` in `src/config.ts`.
