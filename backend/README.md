# Cohort Dashboard API

Read-only demo API for the Cohort Health Metrics Dashboard. It uses Node.js, Express, and PostgreSQL. The schema supports multiple cohorts; the seed creates one active `Bootcamp 2025` cohort using the dashboard's existing sample records. The attendance dates and individual assignment statuses are generated demo records that preserve the totals in `src/data/students.json`.

## Run locally

Requirements: Node.js 20+, Docker Desktop, and npm.

From this `backend` folder:

1. Copy `.env.example` to `.env`.
2. Run `docker compose up -d` to start PostgreSQL.
3. Run `npm install`.
4. Run `npm run db:setup` to create the tables and load the demo cohort.
5. Run `npm run dev`.
6. Keep this terminal open, then open `http://localhost:4000/api/health`; a healthy response includes `"database":"connected"`.
7. In a second terminal, go to the project root and run `npm run dev` to start the dashboard at the URL Vite prints (usually `http://localhost:5173`).

The seeded student names/emails are demonstration data from the existing frontend JSON. Do not replace these with real student information for a public demo. `.env` must stay private and must not be committed.

## API

All successful responses use a `data` field. Errors use `{ "error": { "code": "...", "message": "..." } }`.

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | API and database health check |
| `GET /api/cohorts` | List cohorts |
| `GET /api/cohorts/:cohortId/dashboard` | Dashboard KPIs, assignment totals, and attendance trend |
| `GET /api/cohorts/:cohortId/students?search=&status=` | Student rows; status is `all`, `at-risk`, or `on-track` |
| `GET /api/cohorts/:cohortId/attendance/trends?from=YYYY-MM-DD&to=YYYY-MM-DD` | Date-based attendance aggregates |
| `GET /api/cohorts/:cohortId/assignments/summary` | Submitted, remaining, and expected assignment counts |

Example student response:

```json
{
  "data": [{
    "id": "CH-2401",
    "name": "Aarav Sharma",
    "email": "aarav.sharma@example.com",
    "lastActive": "Today",
    "attendance": { "attended": 18, "total": 20, "percent": 90 },
    "assignments": { "submitted": 8, "total": 10, "percent": 80 },
    "status": "On track",
    "riskReasons": []
  }],
  "count": 1
}
```

The risk rule matches the current frontend: a student is at risk when attendance is below 75% **or** assignment completion is below 60%. Cohort averages are the arithmetic mean of student percentages. CSV export remains client-side, as in the existing UI. This first phase has no authentication, data-entry endpoints, or CSV import; keep it local until authentication and a protected production database are set up.

## Frontend connection

The dashboard fetches `GET /api/cohorts/bootcamp-2025/dashboard` for overview data and `GET /api/cohorts/bootcamp-2025/students` for the table through Vite's local `/api` proxy. If the API is offline, it shows the existing sample JSON instead. The dashboard's top bar shows whether the live API is connected.
