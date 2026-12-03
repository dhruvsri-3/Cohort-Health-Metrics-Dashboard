# Cohort Health Metrics Dashboard

A cohort dashboard for monitoring student attendance, assignment submissions, and cohort progress. It loads live data from the local Express/PostgreSQL backend when available and uses `src/data/students.json` as a fallback.

## Run locally

1. Install Node.js (version 20 or newer).
2. Start the backend and database using the steps in [backend/README.md](backend/README.md). Keep its server running.
3. In a second terminal, from this project folder, run `npm install` (first run only), then `npm run dev`.
4. Open the local frontend URL shown in the terminal (usually `http://localhost:5173`). The top bar says **Live API** when connected, or **Demo data** when the backend is unavailable.

To create a production build, run `npm run build`.

## MVP features

- KPI cards for student count, average attendance, average submission completion, and at-risk count.
- Student search by name, ID, or email; filter by risk status.
- Risk flag when attendance is below 75% **or** assignment completion is below 60%; each row shows the status, while CSV includes the reason.
- Attendance and assignment overview charts.
- CSV export of the currently filtered student list.

## Metric definitions

- Attendance percentage = sessions attended ÷ total sessions × 100.
- Assignment completion = assignments submitted ÷ assignments expected × 100.
- Cohort averages are the arithmetic mean of each student's percentage.
- At risk = attendance below 75% OR assignment completion below 60%.

## Scope and next steps

The dashboard has no authentication yet. During development, Vite forwards `/api` requests to the local Express server. In production, Express serves the built dashboard and API from the same hosted service.

## Public demo deployment (Render)

The root `render.yaml` Blueprint deploys the built frontend and read-only API together as one web service and creates a PostgreSQL database. The backend runs the schema migration and demo-data seed when it starts. The database is restricted to private connections from the hosted service.

1. Push this project, including `render.yaml`, to a GitHub repository you control. Do not add `backend/.env`, credentials, or `node_modules`.
2. In Render, choose **New > Blueprint**, connect that repository, and apply the Blueprint.
3. Wait for the web service health check at `/api/health` to pass, then open the public `onrender.com` URL.
4. Confirm the dashboard shows **Live API** and the demo totals appear before sharing the URL.

This is a public, read-only demo with synthetic records only; it has no login. Do not add real student information. The Blueprint uses free Render resources for a short-lived presentation demo. Render's current free Postgres databases expire 30 days after creation; upgrade or move the database before that date if the demo must remain available longer. Free web services may sleep when idle and take about a minute to wake.
