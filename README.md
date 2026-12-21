# Meridian

A private, mobile-first calendar for one person in the UK (`Europe/London`).

## Features

- Day, week, and month views
- Personal, Work, and Fitness calendars, plus custom categories
- Event create, edit, delete, search, and basic recurrence
- `.ics` import and export
- REST API at `/api/events`
- Light and dark themes, installable as a PWA

## Local development

```bash
npm install
npm run icons
npm run dev
```

The app uses PGlite locally (`.pglite/`) and Postgres when `DATABASE_URL` is set.

## API

- `GET /api/events?from=&to=&q=&categoryId=`
- `POST /api/events`
- `PUT /api/events` with `{ id, ... }` or `PUT /api/events/:id`
- `DELETE /api/events?id=` or `DELETE /api/events/:id`
- `GET /api/ics/export`
- `POST /api/ics/import`
