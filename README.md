# Seology

A private web app that explains in plain language why a website may not be ranking on Google, and prepares fixes for WordPress sites and for Next.js sites on GitHub. For sites whose owner has given permission.

You work in the dashboard. Clients can get a login that shows only the reports you share. A public page about your service is included, and stays off until you publish it.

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
| Stripe, test key only | Payment requests in the client login | No payment requests |
| Open PageRank (free) | Counting websites that link to a client and to competitors | "Not checked" |
| GitHub | Private repositories, opening pull requests | Uses this computer's Git login, and gives you a link to open the pull request yourself |

## Run it on Vercel

Vercel's free plan is for personal, non-commercial use. Client work needs Pro.

1. In Vercel, import this repository. The settings come from `vercel.json`.
2. Open the project's **Storage** tab, create a **Blob** store with **Private** access and connect it to the project. The access cannot be changed later.
3. Under **Settings**, **Environment Variables**, add `SETUP_CODE` with a long random text. Add `CRON_SECRET`, another long random text of letters and digits, for scans that start by themselves. The other names are in `.env.example`.
4. Under **Deployments**, redeploy the latest one. Open the site and choose your password with the setup code.

What is different there:

- **Next.js fixes are not built or tested there.** They go through GitHub with `GITHUB_TOKEN`, and the client's own checks on the pull request have to do that. WordPress fixes work as usual.
- Keys are environment variables. For WordPress, the app shows the name to use.
- Vercel ends work after 5 minutes, so a scan stops in time and lists what it did not get to. Large or slow sites are read in part.
- Scans that start by themselves run once a day, between 5:00 and 6:00 UTC, ten clients a day at most.
- Open PageRank does not work, because a free key is tied to one internet address and Vercel's changes.
- Uploads are limited to about 4.5 MB at once.
- Client data is kept in the project's Blob store. It does not move to your PC or VPS by itself. The free plan allows 2,000 writes and lists a month. Going over blocks the storage for 30 days.

## Try it on Netlify

1. In Netlify, import this repository and choose the branch to deploy. The settings come from `netlify.toml`.
2. Under Environment variables, add `SETUP_CODE` with a long random text. Add `PAGESPEED_API_KEY` and `GEMINI_API_KEY` if you have them.
3. Deploy, open the site, and choose your password with the setup code.

What is different there:

- **Next.js fixes are not built or tested there.** They go through GitHub with `GITHUB_TOKEN`, and the client's own checks on the pull request have to do that. WordPress fixes work as usual.
- Keys are environment variables. For WordPress, the app shows the name to use.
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

[Google's terms](https://ai.google.dev/gemini-api/terms) require the paid tier for apps offered to users in the UK, EU and Switzerland. While only you use the app and clients get a finished report, the rule does not seem to apply. Once clients there log in, turn on billing. That is a reading of the terms, not legal advice. Tell clients that Google processes the scan findings.

## Backlinks

In Search Console, open **Links** and export the tables. Upload them under **Google data**. The app shows who links to the client, and compares the linked pages with the scan, so links that lead to a missing page become a finding. Google shows only a part of all links.

## Client login and payments

Under a client's **Client login**, make a password and send it. The client opens `/client` and sees approved reports that you shared, and nothing else.

Payments use Stripe's own payment page **in test mode only**. A live key is refused on purpose. Before you take real money, settle prices, tax, refunds and terms, and then change that rule in `src/payments.ts`. In India, Stripe opens new accounts [by invitation only](https://support.stripe.com/questions/stripe-accounts-are-invite-only-in-india).

## Public website

Under **Website**, enter your name, email, prices and company details, look at the preview, then publish. Fields left empty are left out, and promises about rankings are refused. Enquiries appear on the same page. There is no email alert. The privacy text describes what the app does and is not legal advice.

## Fixes on WordPress

For self-hosted WordPress with HTTPS. Under **Fixes**, connect with an application password, which WordPress makes for one app and can cancel at any time. The app offers page titles, broken links and missing image descriptions, and SEO descriptions where the SEO plugin allows it.

**There is no pull request here: approving changes the live site.** You see the exact difference first. The app stops if the page changed in the meantime, checks the result, puts everything back if a part fails, and has an undo button.

## Fixes on Next.js

For Next.js sites with Next.js at the top of the repository. Titles, descriptions and canonicals need the App Router.

You choose a finding and give any missing facts. The app makes the change on its own branch in a local copy, builds and tests the site, and shows the difference. Only when you approve does it send that branch to GitHub and open a pull request. It never changes the main branch, merges or deploys.

**Only use it on repositories you trust.** Building a site runs that site's code on your computer or server. Your keys are not handed to it, but it runs as your user and could read your files.

After a fix is live, scan again and open "Compare with an earlier scan".

## Where data is kept

In `SeologyData` in your user folder, outside this project, so it cannot reach git. Deleting a client under **Details** removes everything kept about it.

## Limits

- Does not run JavaScript. Pages that are empty without it are "not checked".
- Does not read Google results. You enter rankings you have seen yourself.
- Cannot see Google Business Profile or reviews, which often matter a lot for local businesses.
- Competitor gaps and target searches are found by matching words, so treat them as leads.

## For development

`npm test` runs the tests against made-up sites on your own computer. `npm run typecheck` checks the types. The product name is `APP_NAME` in `src/config.ts`.
