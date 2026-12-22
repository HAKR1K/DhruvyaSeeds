const pool = require("../config/db");

async function ensureActivitySchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS activity_logs (
      id BIGSERIAL PRIMARY KEY,
      organizer_id TEXT NOT NULL,
      actor_id UUID,
      actor_role TEXT,
      action TEXT NOT NULL,
      area TEXT NOT NULL,
      summary TEXT NOT NULL,
      method TEXT NOT NULL,
      path TEXT NOT NULL,
      status INTEGER NOT NULL,
      details JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS activity_logs_organizer_time_idx
    ON activity_logs (organizer_id, created_at DESC)
  `);
}

async function recordActivity(entry) {
  try {
    await pool.query(
      `INSERT INTO activity_logs
         (organizer_id, actor_id, actor_role, action, area, summary, method, path, status, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        entry.organizerId,
        entry.actorId || null,
        entry.actorRole || null,
        entry.action,
        entry.area,
        entry.summary,
        entry.method,
        entry.path,
        entry.status,
        entry.details ? JSON.stringify(entry.details) : null,
      ],
    );
  } catch (error) {
    console.error("Could not write the activity log:", error.message);
  }
}

async function listActivity(organizerId, { limit, offset }) {
  const [rows, count] = await Promise.all([
    pool.query(
      `SELECT a.id, a.actor_role, a.action, a.area, a.summary, a.method, a.path, a.status, a.details, a.created_at,
              COALESCE(o.username, e.username) AS actor_name,
              COALESCE(o.org_id, e.emp_id) AS actor_code
       FROM activity_logs AS a
       LEFT JOIN organizers AS o ON o.id = a.actor_id
       LEFT JOIN employees AS e ON e.id = a.actor_id
       WHERE a.organizer_id = $1
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT $2 OFFSET $3`,
      [organizerId, limit, offset],
    ),
    pool.query("SELECT COUNT(*)::int AS total FROM activity_logs WHERE organizer_id = $1", [organizerId]),
  ]);
  return { total: count.rows[0].total, entries: rows.rows };
}

module.exports = { ensureActivitySchema, recordActivity, listActivity };
