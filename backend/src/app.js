import express from 'express';
import cors from 'cors';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';

export const app = express();
app.disable('x-powered-by');
app.use(cors({ origin: (process.env.FRONTEND_ORIGIN || 'http://localhost:5173').split(',').map((value) => value.trim()) }));
app.use(express.json({ limit: '32kb' }));

const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const percent = (numerator, denominator) => denominator ? Math.round((numerator / denominator) * 100) : 0;
const riskReasons = (attendance, completion) => [
  ...(attendance < 75 ? ['Low attendance'] : []),
  ...(completion < 60 ? ['Low submissions'] : []),
];
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

app.get('/api/health', asyncRoute(async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok', database: 'connected' });
}));

app.get('/api/cohorts', asyncRoute(async (_req, res) => {
  const result = await pool.query(
    `SELECT id, name, program, starts_on AS "startsOn", ends_on AS "endsOn", is_active AS "isActive"
     FROM cohorts ORDER BY is_active DESC, name`,
  );
  res.json({ data: result.rows });
}));

app.get('/api/cohorts/:cohortId/students', asyncRoute(async (req, res) => {
  const { cohortId } = req.params;
  const query = String(req.query.search || '').trim().slice(0, 100);
  const status = String(req.query.status || 'all');
  if (!['all', 'at-risk', 'on-track'].includes(status)) {
    return res.status(400).json({ error: { code: 'INVALID_STATUS', message: 'status must be all, at-risk, or on-track.' } });
  }
  const result = await pool.query(
    `WITH attendance AS (
       SELECT s.id AS student_id,
         COUNT(ar.session_id) FILTER (WHERE ar.status = 'present')::int AS attended,
         COUNT(ar.session_id)::int AS attendance_total
       FROM students s LEFT JOIN attendance_records ar ON ar.student_id = s.id
       WHERE s.cohort_id = $1 GROUP BY s.id
     ), assignments AS (
       SELECT s.id AS student_id,
         COUNT(sub.assignment_id) FILTER (WHERE sub.status = 'submitted')::int AS submitted,
         COUNT(sub.assignment_id)::int AS assignment_total
       FROM students s LEFT JOIN assignment_submissions sub ON sub.student_id = s.id
       WHERE s.cohort_id = $1 GROUP BY s.id
     )
     SELECT s.id, s.name, s.email, to_char(s.last_active_on, 'YYYY-MM-DD') AS "lastActiveOn",
       a.attended, a.attendance_total AS "attendanceTotal",
       j.submitted, j.assignment_total AS "assignmentTotal",
       CASE WHEN a.attendance_total = 0 THEN 0 ELSE ROUND(a.attended * 100.0 / a.attendance_total)::int END AS "attendancePercent",
       CASE WHEN j.assignment_total = 0 THEN 0 ELSE ROUND(j.submitted * 100.0 / j.assignment_total)::int END AS "completionPercent"
     FROM students s JOIN attendance a ON a.student_id = s.id JOIN assignments j ON j.student_id = s.id
     WHERE s.cohort_id = $1 AND ($2 = '' OR s.name ILIKE '%' || $2 || '%' OR s.id ILIKE '%' || $2 || '%' OR s.email ILIKE '%' || $2 || '%')
     ORDER BY s.name`,
    [cohortId, query],
  );
  const data = result.rows.map((row) => {
    const reasons = riskReasons(row.attendancePercent, row.completionPercent);
    const activeDays = row.lastActiveOn ? Math.max(0, Math.floor((Date.parse('2026-11-19T00:00:00Z') - Date.parse(`${row.lastActiveOn}T00:00:00Z`)) / 86400000)) : null;
    const lastActive = activeDays === null ? 'Unknown' : activeDays === 0 ? 'Today' : activeDays === 1 ? 'Yesterday' : `${activeDays} days ago`;
    return {
      id: row.id, name: row.name, email: row.email, lastActive,
      attendance: { attended: row.attended, total: row.attendanceTotal, percent: row.attendancePercent },
      assignments: { submitted: row.submitted, total: row.assignmentTotal, percent: row.completionPercent },
      status: reasons.length ? 'At risk' : 'On track', riskReasons: reasons,
    };
  }).filter((student) => status === 'all' || (status === 'at-risk' ? student.status === 'At risk' : student.status === 'On track'));
  res.json({ data, count: data.length });
}));

app.get('/api/cohorts/:cohortId/assignments/summary', asyncRoute(async (req, res) => {
  const result = await pool.query(
    `SELECT COUNT(sub.assignment_id)::int AS expected,
       COUNT(sub.assignment_id) FILTER (WHERE sub.status = 'submitted')::int AS submitted,
       COUNT(sub.assignment_id) FILTER (WHERE sub.status = 'missing')::int AS remaining
     FROM assignment_submissions sub JOIN students s ON s.id = sub.student_id
     WHERE s.cohort_id = $1`, [req.params.cohortId],
  );
  const row = result.rows[0];
  res.json({ data: { expected: row.expected, submitted: row.submitted, remaining: row.remaining, completionPercent: percent(row.submitted, row.expected) } });
}));

app.get('/api/cohorts/:cohortId/attendance/trends', asyncRoute(async (req, res) => {
  const { from, to } = req.query;
  if ((from && !datePattern.test(String(from))) || (to && !datePattern.test(String(to)))) {
    return res.status(400).json({ error: { code: 'INVALID_DATE', message: 'from and to must use YYYY-MM-DD format.' } });
  }
  if (from && to && from > to) {
    return res.status(400).json({ error: { code: 'INVALID_DATE_RANGE', message: 'from must be on or before to.' } });
  }
  const result = await pool.query(
    `SELECT to_char(ss.session_date, 'YYYY-MM-DD') AS date,
       COUNT(ar.student_id) FILTER (WHERE ar.status = 'present')::int AS attended,
       COUNT(ar.student_id)::int AS total
     FROM attendance_sessions ss
     LEFT JOIN attendance_records ar ON ar.session_id = ss.id
     WHERE ss.cohort_id = $1 AND ($2::date IS NULL OR ss.session_date >= $2::date)
       AND ($3::date IS NULL OR ss.session_date <= $3::date)
     GROUP BY ss.session_date ORDER BY ss.session_date`,
    [req.params.cohortId, from || null, to || null],
  );
  res.json({ data: result.rows.map((row) => ({ date: row.date, attended: row.attended, total: row.total, percent: percent(row.attended, row.total) })) });
}));

app.get('/api/cohorts/:cohortId/dashboard', asyncRoute(async (req, res) => {
  const [studentsResult, assignmentResult, attendanceResult] = await Promise.all([
    pool.query(
      `WITH attendance AS (
         SELECT s.id AS student_id,
           COUNT(ar.session_id) FILTER (WHERE ar.status = 'present')::int AS attended,
           COUNT(ar.session_id)::int AS sessions
         FROM students s LEFT JOIN attendance_records ar ON ar.student_id = s.id
         WHERE s.cohort_id = $1 GROUP BY s.id
       ), assignments AS (
         SELECT s.id AS student_id,
           COUNT(sub.assignment_id) FILTER (WHERE sub.status = 'submitted')::int AS submitted,
           COUNT(sub.assignment_id)::int AS assignments
         FROM students s LEFT JOIN assignment_submissions sub ON sub.student_id = s.id
         WHERE s.cohort_id = $1 GROUP BY s.id
       )
       SELECT a.student_id AS id, a.attended, a.sessions, j.submitted, j.assignments
       FROM attendance a JOIN assignments j ON j.student_id = a.student_id`, [req.params.cohortId],
    ),
    pool.query(
      `SELECT COUNT(sub.assignment_id)::int AS expected,
         COUNT(sub.assignment_id) FILTER (WHERE sub.status = 'submitted')::int AS submitted,
         COUNT(sub.assignment_id) FILTER (WHERE sub.status = 'missing')::int AS remaining
       FROM assignment_submissions sub JOIN students s ON s.id = sub.student_id WHERE s.cohort_id = $1`,
      [req.params.cohortId],
    ),
    pool.query(
      `SELECT to_char(ss.session_date, 'YYYY-MM-DD') AS date,
         COUNT(ar.student_id) FILTER (WHERE ar.status = 'present')::int AS attended,
         COUNT(ar.student_id)::int AS total
       FROM attendance_sessions ss LEFT JOIN attendance_records ar ON ar.session_id = ss.id
       WHERE ss.cohort_id = $1 GROUP BY ss.session_date ORDER BY ss.session_date`, [req.params.cohortId],
    ),
  ]);
  const students = studentsResult.rows;
  const attendancePercents = students.map((s) => percent(s.attended, s.sessions));
  const completionPercents = students.map((s) => percent(s.submitted, s.assignments));
  const atRisk = students.filter((s) => riskReasons(percent(s.attended, s.sessions), percent(s.submitted, s.assignments)).length > 0).length;
  const average = (values) => values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0;
  const assignments = assignmentResult.rows[0];
  res.json({ data: {
    cohortId: req.params.cohortId,
    students: students.length,
    averageAttendance: average(attendancePercents),
    submissionCompletion: average(completionPercents),
    atRisk,
    assignments: { expected: assignments.expected, submitted: assignments.submitted, remaining: assignments.remaining, completionPercent: percent(assignments.submitted, assignments.expected) },
    attendanceTrend: attendanceResult.rows.map((row) => ({ date: row.date, attended: row.attended, total: row.total, percent: percent(row.attended, row.total) })),
  } });
}));

app.use('/api', (_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'The requested API route was not found.' } }));

if (process.env.NODE_ENV === 'production') {
  const frontendBuild = fileURLToPath(new URL('../../dist/', import.meta.url));
  app.use(express.static(frontendBuild));
  app.get('*', (_req, res) => res.sendFile(fileURLToPath(new URL('../../dist/index.html', import.meta.url))));
}

app.use((_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'The requested route was not found.' } }));
app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'The server could not complete this request.' } });
});
