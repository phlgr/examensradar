# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Examensradar sends email notifications when German judicial examination offices (JPAs) publish new exam results. Users subscribe to JPAs by email (double opt-in, magic-link management) - no app installation or account required.

## Commands

```bash
bun run dev          # Start dev server on port 3000
bun run build        # Build for production
bun run start        # Run production build

bun run lint         # Run type checking (tsgo) + Biome fix
bun run lint:types   # Type check only (tsgo)
bun run lint:fix     # Biome lint/format only

bun run db:generate  # Generate Drizzle migrations
bun run db:migrate   # Apply migrations
bun run db:seed      # Seed database with JPAs
# db:studio was removed — drizzle-kit's sqlite driver is better-sqlite3, which
# has no linux prebuild and needs node-gyp. Use the drizzle-gateway container
# on the server for a GUI.
```

## Architecture

**TanStack Start + tRPC + Drizzle**

```
src/
├── routes/           # File-based routing (TanStack Router)
│   ├── api/          # Protocol endpoints only (tRPC handler, RFC 8058 unsubscribe, .ics)
│   └── *.tsx         # Page components
├── server/           # Server-only code (never imported by client components)
│   ├── trpc.ts       # tRPC context + procedures (publicProcedure, manageProcedure, adminProcedure)
│   ├── routers/      # tRPC routers merged in _app.ts (admin, email, jpa)
│   ├── offices.ts    # loadOffices(): offices + release summaries, the read model for public pages
│   ├── public-data.ts# createServerFn loaders for public pages
│   └── mail*.ts, scraper.ts, scrape-page.ts, admin-auth.ts, manage-auth.ts, …
├── db/
│   ├── schema.ts     # Drizzle schema
│   └── index.ts      # Database queries (exported functions, not raw db access)
└── lib/              # Pure, isomorphic helpers safe for the client (prediction, formatting, seo, tRPC client)
```

**Data access — one way per job:**
- Public, read-only page data → route `loader` calling a `createServerFn` in `src/server/public-data.ts` (built on `loadOffices()`)
- Anything user- or admin-initiated (subscribe, manage, admin auth + CRUD) → tRPC
- Raw route handlers only where the protocol dictates it (sitemap, llms.txt, .ics, RFC 8058 POST, `/r` redirects); they use `src/server/*` helpers, not ad-hoc queries

**Key patterns:**
- No user accounts: subscribers manage their subscriptions via a magic-link manage cookie
- Three tRPC procedure types: `publicProcedure`, `manageProcedure` (requires manage cookie), `adminProcedure` (requires admin session)
- In-app scraper (`src/server/scraper.ts`, booted at server start by the nitro plugin in `src/server/plugins/scraper.ts`) polls each JPA's `scrapeUrl`/`scrapeSelector` and, in the same transaction as the compare-and-swap on `scrape_state.content_hash` (a change is claimed once even with overlapping instances), records the release in `notification_log` and queues one `mail_outbox` row per active subscriber; `src/server/mail-outbox.ts` drains the outbox with retries/backoff, leases rows so overlapping instances never take the same mail, and picks up leftovers after a restart. Manual triggering goes through the admin page's "Jetzt prüfen" (`jpa.scrapeNow`), which runs the same CAS-guarded check
- The results button in mails links to `/r/$jpa` (`src/server/tracked-link.ts`), the same URL for every subscriber so a click can't be tied to one; it 302-redirects to the office page resolved server-side (never from the URL) and reports a `mail_click` custom event to Rybbit server-side (needs `RYBBIT_API_KEY` with `ingest:write` so the reader's IP/UA count, not the server's); HEAD probes from link scanners are not reported. Legacy `/r/$mailId/$link` links (sent 2026-11-30/12-01) only redirect, never report
- All mail goes through `mail_outbox` — results mail (one row per subscriber per release) and transactional mail (`confirm`, `welcome`, `manage-link`, no release). Queue transactional mail with `queueMail()` from `src/server/mail-outbox.ts`; never call SMTP directly. Mail is rendered at send time from the subscriber's current state, so a stale row is skipped instead of sent
- An office's `slug` is its URL segment as-is (`koeln`, `baden-wuerttemberg`; `SLUG_PATTERN` in `src/lib/seo.ts`), and it also keys the exam calendar (`OFFICE_SOURCES`). `src/db/slugs.test.ts` fails if the two drift apart
- The `subscription` table is a legacy ntfy archive — nothing reads or writes it

**Database:** Bun SQLite with Drizzle ORM. Path: `./data/examensradar.db`

## Code Style

- **Formatter:** Biome with tabs, double quotes
- **Pre-commit:** lefthook runs type checking, Biome fix, and knip (unused exports)
- **Imports:** Use `@/` alias for `src/` directory
