import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';

const cohort = { id: 'bootcamp-2025', name: 'Bootcamp 2025', program: 'Full Stack Development' };
const sessionDates = Array.from({ length: 20 }, (_, index) => {
  const date = new Date(Date.UTC(2026, 10, 19 - (19 - index)));
  return date.toISOString().slice(0, 10);
});
const assignmentTitles = [
  'HTML and CSS Foundations', 'JavaScript Essentials', 'Responsive Layouts', 'DOM and Events',
  'React Components', 'State and Props', 'API Integration', 'Database Basics',
  'Full Stack Project', 'Project Presentation',
];

const demoPath = new URL('../../src/data/students.json', import.meta.url);
const students = JSON.parse(await readFile(fileURLToPath(demoPath), 'utf8'));
const client = await pool.connect();

try {
  await client.query('BEGIN');
  await client.query(
    `INSERT INTO cohorts (id, name, program, starts_on, ends_on, is_active)
     VALUES ($1, $2, $3, DATE '2026-11-01', DATE '2027-03-31', TRUE)
     ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, program = EXCLUDED.program, is_active = TRUE`,
    [cohort.id, cohort.name, cohort.program],
  );

  // Replace only this demo cohort's seeded detail records; other cohorts are preserved.
  await client.query('DELETE FROM students WHERE cohort_id = $1', [cohort.id]);
  await client.query('DELETE FROM attendance_sessions WHERE cohort_id = $1', [cohort.id]);
  await client.query('DELETE FROM assignments WHERE cohort_id = $1', [cohort.id]);

  for (const [index, date] of sessionDates.entries()) {
    await client.query(
      'INSERT INTO attendance_sessions (cohort_id, session_date, label) VALUES ($1, $2, $3)',
      [cohort.id, date, `Session ${index + 1}`],
    );
  }

  for (const [index, title] of assignmentTitles.entries()) {
    const dueDate = new Date(Date.UTC(2026, 10, 2 + (index * 2))).toISOString().slice(0, 10);
    await client.query(
      'INSERT INTO assignments (id, cohort_id, title, due_on) VALUES ($1, $2, $3, $4)',
      [`bootcamp-2025-a${index + 1}`, cohort.id, title, dueDate],
    );
  }

  const attendanceSessions = await client.query(
    'SELECT id FROM attendance_sessions WHERE cohort_id = $1 ORDER BY session_date',
    [cohort.id],
  );

  for (const [studentIndex, student] of students.entries()) {
    const lastActiveOn = student.lastActive === 'Today' ? '2026-11-19'
      : student.lastActive === 'Yesterday' ? '2026-11-18'
        : `2026-11-${String(Math.max(1, 19 - Number.parseInt(student.lastActive, 10))).padStart(2, '0')}`;
    await client.query(
      'INSERT INTO students (id, cohort_id, name, email, last_active_on) VALUES ($1, $2, $3, $4, $5)',
      [student.id, cohort.id, student.name, student.email, lastActiveOn],
    );

    for (const [index, session] of attendanceSessions.rows.entries()) {
      const status = index >= 20 - student.attendance.attended ? 'present' : 'absent';
      await client.query(
        'INSERT INTO attendance_records (student_id, session_id, status) VALUES ($1, $2, $3)',
        [student.id, session.id, status],
      );
    }

    for (let index = 0; index < assignmentTitles.length; index += 1) {
      const submitted = index < student.assignments.submitted;
      const submittedAt = submitted
        ? new Date(Date.UTC(2026, 10, 3 + index * 2, 12 + (studentIndex % 8))).toISOString()
        : null;
      await client.query(
        'INSERT INTO assignment_submissions (assignment_id, student_id, status, submitted_at) VALUES ($1, $2, $3, $4)',
        [`bootcamp-2025-a${index + 1}`, student.id, submitted ? 'submitted' : 'missing', submittedAt],
      );
    }
  }

  await client.query('COMMIT');
  console.log(`Seeded ${students.length} demo students, ${sessionDates.length} attendance sessions, and ${assignmentTitles.length} assignments.`);
} catch (error) {
  await client.query('ROLLBACK');
  console.error('Database seed failed:', error.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
