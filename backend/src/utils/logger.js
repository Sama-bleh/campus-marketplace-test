// Structured logging: one JSON object per line.
// On Lambda, everything written with console.* goes to CloudWatch Logs
// (log group /aws/lambda/<function-name>). JSON lines can be searched there
// with CloudWatch Logs Insights, e.g.:  filter type = "AUDIT" and event = "USER_SUSPENDED"
//
// RULE: never log passwords, tokens, DATABASE_URL or API secrets.

function write(level, type, data) {
  const line = JSON.stringify({ time: new Date().toISOString(), level, type, ...data });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

module.exports = {
  info: (type, data = {}) => write('info', type, data),
  warn: (type, data = {}) => write('warn', type, data),
  error: (type, data = {}) => write('error', type, data),
  // Audit trail: who did what to which record. Used for every important write.
  audit: (event, data = {}) => write('info', 'AUDIT', { event, ...data }),
};
