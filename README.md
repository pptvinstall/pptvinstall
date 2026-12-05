# Picture Perfect TV Install

The booking website for Picture Perfect TV Install (pptvinstall.com): TV mounting and smart home installs across Metro Atlanta.

## What it does

- Public pages: home, services, city pages (`/areas/...`), gallery, FAQ, contact, partners.
- Instant quote tool (`/quote`) and online booking (`/booking`).
- Owner tools: dashboard (`/dashboard`) and Job OS pages under `/admin` (not linked, admin token required).
- Booking emails, calendar files, and optional texts, payments and photo reading.

## Run it on a computer

1. `npm install`
2. Copy `.env.example` to `.env` and fill in what you need.
3. `npm run dev`, then open http://localhost:5000

## Before you ship a change

```bash
npm run check   # type check
npm test        # pricing, Job OS, website and booking tests
npm run build   # production build
```

## Hosting

Runs on Render (see `render.yaml`) with a Neon PostgreSQL database. Secrets live in the Render dashboard only.

More detail is in `docs/` (start with `docs/ARCHITECTURE.md`). Old setup guides are kept in `docs/archive/`.

Copyright (c) 2025 Picture Perfect TV Install
