// The ONLY place that talks to Neon. Same driver as Lab 5.
//
// The driver sends every query over HTTPS (no long-lived connection), which is
// exactly what Lambda needs: a function may be frozen or thrown away at any time.
//
// Two ways to run SQL:
//   1. Tagged template (fixed queries):   await sql`SELECT * FROM users WHERE id = ${id}`
//   2. sql.query(text, params) (queries built at runtime, e.g. search filters):
//        await sql.query('SELECT ... WHERE price >= $1', [minPrice])
// Both send values as SEPARATE parameters, never glued into the SQL text,
// so SQL injection is impossible.
const { neon } = require('@neondatabase/serverless');
const { AppError } = require('../utils/AppError');

let sql = null;

function getSql() {
  if (!sql) {
    const url = (process.env.DATABASE_URL || '').trim();
    if (!url) {
      throw new AppError(500, 'DATABASE_NOT_CONFIGURED', 'The database is not configured.');
    }
    sql = neon(url);
  }
  return sql;
}

// Postgres error code 23505 = unique_violation (e.g. e-mail already used,
// or a second active request on the same listing).
function isUniqueViolation(error, constraintName) {
  if (!error || error.code !== '23505') return false;
  return constraintName ? error.constraint === constraintName : true;
}

module.exports = { getSql, isUniqueViolation };
