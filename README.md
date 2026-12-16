# BVB Away Ticket Monitor

A Vercel API that checks official Borussia Dortmund away-ticket information and the official BVB ticket shop, then sends Telegram alerts when monitored content changes and contains availability/presale wording.

## Official sources
- Away-ticket information: https://www.bvb.de/de/de/tickets/ticket-informationen/auswaertstickets.html
- Official BVB ticket shop: https://www.ticket-onlineshop.com/ols/bvb/de/maenner/channel/shop/index

BVB states that away-ticket presale timing depends on the host club and is announced once tickets are available to BVB.

## Required Vercel environment variables
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_CHAT_ID`
- `CRON_SECRET`
- Redis credentials supplied by Upstash for Vercel (`KV_REST_API_URL` and `KV_REST_API_TOKEN`, or `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`)

Never commit real secrets to GitHub.

## Endpoints
- `GET /api/health`: health check
- `GET /api/check` or `POST /api/check`: performs one check; requires `Authorization: Bearer <CRON_SECRET>` or `x-cron-secret: <CRON_SECRET>`

## Scheduling
Use an external scheduler that supports a 2-minute interval, such as cron-job.org. Configure it to call `https://YOUR-VERCEL-DOMAIN/api/check` every 2 minutes with the header `Authorization: Bearer YOUR_CRON_SECRET`.

Vercel Hobby Cron does not support a 2-minute schedule.

## Detection limitations
The first check stores a baseline and does not alert. Later checks notify only when page text changes and an availability/presale phrase is present. The shop may render inventory dynamically or behind session-specific flows; this initial generic monitor must be tested against the live shop before relying on it. It does not log in, bypass queues, reserve, or purchase tickets.
