CREATE TABLE IF NOT EXISTS cohorts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  program TEXT NOT NULL,
  starts_on DATE,
  ends_on DATE,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS one_active_cohort ON cohorts (is_active) WHERE is_active;

CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  cohort_id TEXT NOT NULL REFERENCES cohorts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  last_active_on DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (cohort_id, email)
);

CREATE TABLE IF NOT EXISTS attendance_sessions (
  id BIGSERIAL PRIMARY KEY,
  cohort_id TEXT NOT NULL REFERENCES cohorts(id) ON DELETE CASCADE,
  session_date DATE NOT NULL,
  label TEXT,
  UNIQUE (cohort_id, session_date)
);

CREATE TABLE IF NOT EXISTS attendance_records (
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  session_id BIGINT NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'excused')),
  PRIMARY KEY (student_id, session_id)
);

CREATE TABLE IF NOT EXISTS assignments (
  id TEXT PRIMARY KEY,
  cohort_id TEXT NOT NULL REFERENCES cohorts(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  due_on DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS assignment_submissions (
  assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('submitted', 'missing')),
  submitted_at TIMESTAMPTZ,
  PRIMARY KEY (assignment_id, student_id),
  CHECK ((status = 'submitted' AND submitted_at IS NOT NULL) OR (status = 'missing' AND submitted_at IS NULL))
);

CREATE INDEX IF NOT EXISTS students_cohort_name_idx ON students (cohort_id, name);
CREATE INDEX IF NOT EXISTS sessions_cohort_date_idx ON attendance_sessions (cohort_id, session_date);
CREATE INDEX IF NOT EXISTS assignments_cohort_due_idx ON assignments (cohort_id, due_on);
