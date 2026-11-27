-- There is deliberately NO "register as admin" endpoint (anyone could call it).
-- To create an admin: register a normal account in the app first, then run this
-- in the Neon SQL Editor with that account's e-mail.
UPDATE users
SET role = 'admin', updated_at = now()
WHERE email = lower('PUT-THE-EMAIL-HERE@your-university.edu')
RETURNING id, name, email, role;
