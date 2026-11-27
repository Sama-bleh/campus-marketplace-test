# Sama's Guide — Service A: Accounts and Moderation

> This is the A-to-Z guide for **your part only**. The team guide ([GUIDE.md](GUIDE.md)) covers the
> shared setup (tools, accounts, Neon, Floci). Here you get: what you own, the order to build it,
> every file explained, how it connects to Marvel's and Mostafa's services, your cloud part,
> your tests, your report statement, and the questions you will be asked in the live discussion.
>
> Every phase ends with a ✅ **Checkpoint**. Don't start the next phase until it passes.

**Contents**

0. [Your job on one page](#0-your-job-on-one-page)
1. [Your files](#1-your-files)
2. [Setup (shared, do it once)](#2-setup)
3. [Build it step by step (8 pull requests)](#3-build-it-step-by-step)
4. [The important code, explained line by line](#4-the-important-code-explained)
5. [How your service connects to B and C](#5-how-your-service-connects-to-b-and-c)
6. [Your cloud part (Floci)](#6-your-cloud-part-floci)
7. [Your tests](#7-your-tests)
8. [Troubleshooting (Service A)](#8-troubleshooting-service-a)
9. [Your individual contribution statement (draft)](#9-your-individual-contribution-statement-draft)
10. [Live discussion: questions and answers](#10-live-discussion-questions-and-answers)
11. [Final checklist](#11-final-checklist)

---

## 0. Your job on one page

### 0.1 What you own

| | |
|---|---|
| **Service** | A. Accounts and Moderation |
| **Business capability** | *Who may use the marketplace, and keeping it safe.* Every function below is about identity, trust or moderation, so it is one coherent capability (not "unrelated screens"). |
| **Shared tasks you lead** | Authentication/identity (the JWT middleware everyone uses) · Logging and monitoring · Turnstile on register |
| **Lambda function** | `campus-accounts-api` |
| **API paths** | `/api/auth/*`, `/api/users/*`, `/api/admin/*` (+ `/api/health`, `/api/health/db`) |

### 0.2 Your functionalities (the Phase 1 feedback is fixed)

Feedback said: *"Login is not counted as a functionality; please find one more."* Login is now only part of
function 1. Your four main functions are:

| # | Function | Real business logic in it (not CRUD) |
|---|---|---|
| **A1** | **Secure registration and login** | University e-mail domains only · Cloudflare Turnstile bot check verified on the server · bcrypt hashing · JWT · rate limiting (5 sign-ups / 10 min, 10 logins / min per IP) · timing-safe login · suspended accounts blocked |
| **A2** | **Profile management** | Partial update (PATCH) of only allowed fields (a student cannot make themself admin) · **change password** needs the current password and refuses the same password · profile stats (active and sold listings, read from Service B's data) |
| **A3** | **Moderation queue** | Admin-only (role check on the server) · oldest-first queue with "open reports on this listing" count · 4 decisions: **dismiss / hide / remove / suspend** · one decision closes **all** open reports of that listing · dismissing the last report **restores** an auto-hidden listing · a report can't be reviewed twice · admin stats dashboard |
| **A4** | **User management with a suspension cascade** | Suspend needs a reason · suspension **in one database transaction**: blocks login *and* existing tokens, hides the user's listings (Service B), cancels their active requests (Service C), frees other sellers' items they had reserved · reactivation restores **only** listings hidden because of the suspension · admins can't suspend admins or themselves |

### 0.3 Your AWS services (requirement: at least 3)

| AWS service | What it does for Service A | Where |
|---|---|---|
| **AWS Lambda** | runs your Express code as `campus-accounts-api` (`SERVICE_NAME=accounts`) | `infra/04-lambdas.sh` |
| **Amazon API Gateway** (HTTP API) | 12 public routes + their OPTIONS routes point at your function. Anything else gets 404 from the gateway | `infra/05-api-gateway.sh` (`ROUTES_accounts`) |
| **AWS IAM** | role `campus-accounts-lambda-role` with a least-privilege policy | `infra/01-iam.sh` |
| **AWS Secrets Manager** | stores `JWT_SECRET`, `TURNSTILE_SECRET_KEY`, `DATABASE_URL` encrypted. Your function reads them at cold start | `infra/02-secrets.sh` + `backend/src/config/index.js` |
| **Amazon CloudWatch Logs** | request logs + **AUDIT trail** (USER_REGISTERED, USER_SUSPENDED, ReportReviewed …) + **SECURITY_ALERT** lines (rate limit) | `backend/src/utils/logger.js`, log group `/aws/lambda/campus-accounts-api` |

### 0.4 Why you go first

Marvel's and Mostafa's routes all start with `requireAuth`, which **you** write. Until your
register/login/JWT middleware is merged into `main`, they can't test anything that needs a logged-in user.
**Priority #1: get PR 1–3 (Section 3) merged in week 1.**

---

## 1. Your files

```
backend/
├── db/schema.sql                         ← the "users" table part is yours
├── db/make-admin.sql                     ← yours
├── src/
│   ├── config/index.js                   ← yours (Secrets Manager loader)
│   ├── middleware/
│   │   ├── auth.js                       ← yours ★ (requireAuth, requireRole) - used by everyone
│   │   ├── turnstile.js                  ← yours (bot check)
│   │   └── rateLimit.js                  ← yours (login/register limiter)
│   ├── utils/logger.js                   ← yours (logging & monitoring lead)
│   ├── routes/accounts.js                ← yours
│   ├── controllers/accountsController.js ← yours
│   └── services/
│       ├── authService.js                ← yours (register, login, profile, password)
│       ├── adminService.js               ← yours (stats, queue, review, user list, suspend)
│       └── moderationService.js          ← yours (hide/restore/remove listing, suspend cascade)
├── src/rules/marketplaceRules.js         ← shared file; yours = canApplyReportAction
└── tests/validators.test.js              ← the "A:" tests are yours; rules.test.js "A:" tests too

frontend/src/
├── context/AuthContext.jsx               ← yours (who is logged in)
├── api/client.js                         ← shared file; yours = tokenStore, authApi, adminApi
├── components/Turnstile.jsx              ← yours
├── components/ui.jsx                     ← shared file; yours = ProtectedRoute
└── pages/
    ├── Login.jsx                         ← yours
    ├── Register.jsx                      ← yours
    ├── Profile.jsx                       ← yours
    ├── AdminReports.jsx                  ← yours (stats + moderation queue)
    └── AdminUsers.jsx                    ← yours (search, suspend, reactivate)

infra/
├── 01-iam.sh                             ← yours (all three roles, same pattern)
├── 02-secrets.sh                         ← yours
└── secrets.example.json                  ← yours
```

---

## 2. Setup

Do phases **1, 2, 4 and 5.1** of [GUIDE.md](GUIDE.md) first (tools, accounts, Neon, `backend/.env`).
Things that are specifically your job there:

1. **Cloudflare Turnstile** (GUIDE §2.3): create the widget. For local and Floci you use the **test keys**:
   - frontend site key `1x00000000000000000000AA`
   - backend secret `1x0000000000000000000000000000000AA`
2. **`ALLOWED_EMAIL_DOMAINS`** in `backend/.env` = your university's real e-mail domain (no `@`).
   Several domains: `bue.edu.eg,students.bue.edu.eg`.
3. **`JWT_SECRET`**: generate it, never share it in chat:
   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

✅ **Checkpoint 2**: `cd backend && npm run dev`, then http://localhost:3000/api/health/db answers 200.

---

## 3. Build it step by step

Each step = **one branch + one pull request** from **your own GitHub account**. Small, explained PRs are your
best evidence of ownership (the report needs "repository links (commits/PRs)").

> **How to use the generated code honestly:** for each step, open the file from the project, read it
> top to bottom with this guide, then **type it into your branch yourself**. Changing names or messages is
> fine as long as the tests still pass. Commit when the step's test passes. If you can't explain a line,
> don't commit it. Ask first.

Branch pattern (Milestone 1 promised this): `feature/a-<topic>`.

```bash
git checkout main && git pull
git checkout -b feature/a-<topic>
# ... type / edit, test ...
git add <only your files>
git commit -m "A: <what and why>"
git push -u origin feature/a-<topic>
# GitHub → Compare & pull request → description: What / Why / How I tested → ask a teammate to review → Merge
```

---

### PR 1 — `feature/a-users-table` · the users table

**Files:** the `users` block of `backend/db/schema.sql`, `backend/db/make-admin.sql`

**Understand:**
- `email VARCHAR(254) NOT NULL UNIQUE`: the **database** refuses a second account with the same e-mail, even
  if two people register at the same moment. The API turns that error (`23505`) into `409 EMAIL_TAKEN`.
- `password_hash TEXT`: we never store the password, only the bcrypt hash.
- `role CHECK (role IN ('student','admin'))` and `status CHECK (status IN ('active','suspended'))`: invalid
  values are impossible even if the API has a bug.
- `suspended_reason`: the admin's reason, shown on the Users page.
- There is **no** "register as admin" endpoint, because anyone could call it. Admins are made with
  `make-admin.sql` in the Neon console.

**Test:** run the `users` block in Neon SQL Editor (dev branch) → Tables → `users` exists.

---

### PR 2 — `feature/a-register-login` · register + login (function A1)

**Files:** `middleware/turnstile.js`, `middleware/rateLimit.js`, `services/authService.js` (register, login,
issueToken), `controllers/accountsController.js` (register, login), `routes/accounts.js` (the `auth` router),
the `accounts` part of `app.js`.

**The flow of `POST /api/auth/register`:**
```
registerLimiter        5 per 10 min per IP, else 429 TOO_MANY_REQUESTS (+ SECURITY_ALERT log line)
  → verifyTurnstile    no X-Turnstile-Token header → 403 · Cloudflare says no → 403 · Cloudflare down → 502
  → controller.register   validate name/email/domain/password/phone/faculty → 400 with details per field
  → authService.register  bcrypt.hash(password, 10) → INSERT → duplicate e-mail → 409 EMAIL_TAKEN
  → 201 { user, token }   (the user is logged in straight away)
```

**The flow of `POST /api/auth/login`:**
```
loginLimiter (10/min/IP) → validate → SELECT user by e-mail
→ bcrypt.compare (ALWAYS runs, even if the e-mail doesn't exist: timing-safe)
→ wrong e-mail OR wrong password → the SAME 401 INVALID_CREDENTIALS (never say which one was wrong)
→ suspended → 403 ACCOUNT_SUSPENDED (only after the password was right, so nobody learns who is suspended)
→ 200 { user, token }
```

**Test (REST Client, `docs/api-tests.http`):** T03, T04, T05, T06 (twice: 201 then 409), T07, T08, T09, T10, T39.
Then `npm test` → the `A:` validator tests pass.

---

### PR 3 — `feature/a-jwt-middleware` · `requireAuth` + `requireRole` ★ merge ASAP

**Files:** `middleware/auth.js`

**Understand (you WILL be asked):**
1. Reads `Authorization: Bearer <token>` → missing → `401 AUTH_REQUIRED`.
2. `jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'], issuer: 'campus-marketplace' })`
   - expired → `401 TOKEN_EXPIRED` · changed by hand / wrong secret → `401 INVALID_TOKEN`
   - `algorithms: ['HS256']` blocks the famous "alg: none" attack.
3. **Loads the user from the database** on every request → deleted → 401 · suspended → `403 ACCOUNT_SUSPENDED`.
   This costs one tiny query but makes a suspension work **immediately**, even for a token issued earlier.
4. Puts `req.user = { id, name, email, role, status }` for every controller in A, B and C.
5. `requireRole('admin')` → anyone else gets `403 FORBIDDEN`. It is mounted once on the whole admin router:
   `admin.use(requireAuth, requireRole('admin'))`.

**Tell Marvel and Mostafa in the PR description:**
> "To protect your routes: `const { requireAuth } = require('../middleware/auth'); router.use(requireAuth);`.
> Inside controllers use `req.user.id` and `req.user.role`."

**Test:** T11 (no token → 401), T12 (fake token → 401), T13 (valid → 200), T16 (student on admin route → 403).

---

### PR 4 — `feature/a-profile` · profile + change password (function A2)

**Files:** `authService.js` (getProfile, updateProfile, changePassword), controller (getMe, updateMe,
changePassword), `users` router.

**Understand:**
- `PATCH /api/users/me` is **PATCH**, not PUT, because only the fields that are sent change. The SQL keeps the
  others with `COALESCE` / `CASE WHEN`.
- The controller **rejects unknown fields**: sending `{ "role": "admin" }` gives 400 (test T15). This stops
  "mass assignment" attacks, where a user edits fields they shouldn't.
- Change password: current password must be right (401), new one must be strong (400) and different (409).
- `getProfile` counts the user's active and sold listings: your service **reads Service B's data**.

**Test:** T13, T14, T15 + change the password from the Profile page later.

---

### PR 5 — `feature/a-auth-pages` · frontend: login, register, profile

**Files:** `frontend/src/context/AuthContext.jsx`, `components/Turnstile.jsx`, `pages/Login.jsx`,
`pages/Register.jsx`, `pages/Profile.jsx`, the `tokenStore` / `authApi` part of `api/client.js`,
`ProtectedRoute` in `components/ui.jsx`.

**How the frontend uses your API:**
```
Register.jsx ── <Turnstile> gives a token ──▶ authApi.register(data, token)
                                              POST /api/auth/register  header X-Turnstile-Token
             ◀── 201 { user, token } ── AuthContext saves token in localStorage, sets user → go to Browse
Login.jsx    ── authApi.login() ──▶ 200 { user, token } → saved the same way
Any page     ── apiRequest() adds "Authorization: Bearer <token>" automatically
Page reload  ── AuthContext calls GET /api/users/me → if 401, token is removed (logged out)
Any 401      ── client.js fires "auth:expired" → AuthContext logs out
```
- `Register.jsx` resets the Turnstile widget after a failed submit, because a token can be used only once.
- `ProtectedRoute` hides pages from logged-out users and admin pages from students. This is **only UX**: the
  real protection is `requireAuth` / `requireRole` on the server.

**Test:** `cd frontend && npm run dev` → register with a gmail address (clear error) → register with a
university address → you land on Browse → refresh (still logged in) → Profile → edit → change password → log out.

---

### PR 6 — `feature/a-moderation-queue` · admin queue + review (function A3)

**Files:** `services/moderationService.js` (hideListing, restoreListing, removeListing), `adminService.js`
(getStats, listReports, reviewReport), `canApplyReportAction` in `rules/marketplaceRules.js`, controller
(getStats, listReports, reviewReport), `admin` router, `pages/AdminReports.jsx`, `adminApi` in `client.js`.

**What each decision does (`PATCH /api/admin/reports/:id` with `{ action, note }`):**

| Action | Listing (Service B) | Requests (Service C) | Seller (Service A) | Reports |
|---|---|---|---|---|
| `dismiss` | if it was auto-hidden by reports and **no open reports are left** → back to `available` | – | – | this report → `dismissed` |
| `hide` | → `hidden` (reason `admin`) | active request → `cancelled` | – | **all** open reports of the listing → `actioned` |
| `remove` | → `removed` (final) | active request → `cancelled` | – | all → `actioned` |
| `suspend` | seller's listings hidden | seller's requests cancelled | → `suspended` | all → `actioned` |

Rules that give 409: report already reviewed · hiding a sold/removed listing · removing a removed listing ·
suspending an admin. Unknown action → 400. Unknown report → 404.

**Test:** make your account admin (`make-admin.sql`, log in again). Let Mostafa's service (or REST Client T37)
create a report → Moderation page → try each action on different reports → check `listings.status` in Neon.

---

### PR 7 — `feature/a-user-management` · suspend / reactivate cascade (function A4)

**Files:** `moderationService.js` (suspendUser, reactivateUser), `adminService.js` (listUsers,
setUserStatus), controller (listUsers, setUserStatus), `pages/AdminUsers.jsx`.

**The suspension transaction** (`sql.transaction([...])`: all 4 succeed or none):
```sql
1. UPDATE users     SET status='suspended', suspended_reason=…        WHERE id=user AND role<>'admin'
2. UPDATE requests  SET status='cancelled'  WHERE status IN (pending, accepted) AND (buyer=user OR seller=user)
3. UPDATE listings  SET status='hidden', hidden_reason='suspension'   WHERE seller=user AND status IN (available, reserved)
4. UPDATE listings  SET status='available'  WHERE status='reserved' AND no active request exists
                                            (= items of OTHER sellers that this user had reserved)
```
Why one transaction? If step 3 failed after step 1, the user would be blocked but their listings still
public: a half-finished, inconsistent state.

**Reactivation** brings back only listings with `hidden_reason = 'suspension'`. A listing hidden because of
reports stays hidden. That is why the `hidden_reason` column exists.

**Checks before suspending:** user exists (404) · not yourself (409 CANNOT_CHANGE_SELF) · not an admin
(409 CANNOT_SUSPEND_ADMIN) · status actually changes (409 STATUS_UNCHANGED) · reason 5–300 chars (400).

**Test (2 browsers):** student X has a listing and has reserved student Y's item → admin suspends X →
the page says "1 listing hidden, 1 request cancelled" → X's next click logs them out, and login says
"suspended" → Y's item is `available` again → reactivate X → X's listing is back.

---

### PR 8 — `feature/a-cloud-secrets-iam` · your cloud part

**Files:** `backend/src/config/index.js`, `utils/logger.js`, `infra/01-iam.sh`, `infra/02-secrets.sh`,
`infra/secrets.example.json`. Details in Section 6.

✅ **Checkpoint 3**: all 8 PRs merged from your account; GitHub → Insights → Contributors shows your commits.

---

## 4. The important code explained

### 4.1 Why JWT (and not sessions)
Lambda copies are **stateless**: request 1 may run in copy A and request 2 in copy B, so we can't keep a
"logged-in users" list in memory (Lab 8: *"scaling out only works if the app is stateless"*). A JWT is a
**signed** note `{ sub: userId, role, exp }` that the browser sends with every request. Any copy can check the
signature with `JWT_SECRET`, with no shared memory needed. The token is signed, **not encrypted**: anyone can
read it, so we never put private data in it. Nobody can **change** it without the secret.

### 4.2 Why bcrypt (bcryptjs)
- Hashing is one-way: even if the database leaks, the passwords don't.
- bcrypt adds a random **salt** (same password → different hash) and is **deliberately slow** (cost 10), so
  guessing millions of passwords takes forever.
- We use **bcryptjs** (pure JavaScript) instead of `bcrypt` (compiled C++). A Windows-compiled binary inside the
  Lambda zip would crash on Lambda's Linux. Same algorithm, same `$2a$`/`$2b$` hashes.
- Passwords are capped at **72 bytes** because bcrypt ignores anything after that.

### 4.3 Why the login is "timing-safe"
If an unknown e-mail answered in 1 ms and a known e-mail in 80 ms (bcrypt time), an attacker could find out
which e-mails are registered. We **always** run `bcrypt.compare` (against a dummy hash if needed) and always
answer the same `401 Wrong e-mail or password`.

### 4.4 Why the rate limiter reads `requestContext.http.sourceIp`
`X-Forwarded-For` is a header any client can fake (Lab 8 test S3). API Gateway writes the **real** client IP
into the Lambda event, and we read that. **Honest limitation:** counts live in memory, so each Lambda copy
counts separately. Upgrade: API Gateway throttling or AWS WAF.

### 4.5 Why Turnstile fails closed
If `TURNSTILE_SECRET_KEY` is missing, the middleware **throws** (500) instead of letting everyone through.
A security check that silently switches itself off is worse than none (Lab 5 O1).

### 4.6 `config/index.js` — secrets at cold start
On Lambda, `SECRET_ID=campus-marketplace/config` is set. On the first request (cold start), the code calls
`GetSecretValue` once and copies the values into `process.env`, then they stay in memory. It logs only the
**names** of the keys, never the values. Locally `SECRET_ID` is empty and `.env` is used instead.

### 4.7 The error shape
Everything you throw (`badRequest`, `forbidden`, `conflict`…) ends in `middleware/common.js → errorHandler`:
`{ "error": { "code": "EMAIL_TAKEN", "message": "An account with this e-mail already exists.", "details": {…} } }`.
`Register.jsx` shows `message` and each `details` line under the form: the "clear error message" the
requirements ask for. Unknown errors become `500 INTERNAL_ERROR` with **no stack trace** sent to the browser
(Lab 3 trust boundary). The stack goes to CloudWatch only.

---

## 5. How your service connects to B and C

The requirements say: *"Each service must be connected to at least one of the other services or apply real
business logic."* Yours does both:

| Connection | Direction | Code |
|---|---|---|
| `requireAuth` / `requireRole` protect every route of B and C | A → B, C | `middleware/auth.js` |
| `req.user.id` becomes `seller_id` (B), `buyer_id`, `sender_id`, `reporter_id` (C) | A → B, C | all controllers |
| Mostafa's auto-moderation calls **your** `moderation.hideListing(id, 'reports')` | C → A | `reportService.js` |
| Reports created in C appear in **your** queue; your decisions change listings (B) and requests (C) | C → A → B, C | `adminService.reviewReport` |
| Suspension hides B's listings and cancels C's requests in one transaction | A → B, C | `moderationService.suspendUser` |
| Hidden listings disappear from Marvel's search (`status IN ('available','reserved')` and `u.status='active'`) | A → B | `listingService.search` |
| Profile shows counts from B's listings | B → A | `authService.getProfile` |

**Diagram for your report section:**
```
           Service C (Mostafa)                      Service A (Sama)                       Service B (Marvel)
 POST /api/reports ── report row ──────▶  GET /api/admin/reports (queue)
 3 reporters → hideListing() ─────────▶  moderationService ── hide/remove/restore ────▶ listings.status
                                          PATCH /api/admin/reports/:id
                                          PATCH /api/admin/users/:id/status
 requests.status ◀── cancel active ────  suspendUser() (1 transaction) ── hide own ────▶ listings.status
                                          requireAuth (JWT) ─────────── protects ──────▶ every B and C route
```

---

## 6. Your cloud part (Floci)

Do GUIDE.md §7.1–7.2 first (start Floci, fill `infra/secrets.json`). Then, in Git Bash at the project root:

### 6.1 IAM roles — `bash infra/01-iam.sh`
Creates 3 roles (one per function, same pattern, so you can explain all three). Yours:

`campus-accounts-lambda-role`
- **Trust policy**: only `lambda.amazonaws.com` may use the role (*who*).
- **Inline policy** `campus-accounts-api-policy` (*what*), 3 statements, never `"Resource": "*"`:

| Sid | Allows | Only on |
|---|---|---|
| `OwnLogsOnly` | `logs:CreateLogStream`, `logs:PutLogEvents` | `/aws/lambda/campus-accounts-api` |
| `ReadAppSecretOnly` | `secretsmanager:GetSecretValue` | `campus-marketplace/config-*` |
| `PublishEventsOnly` | `sqs:SendMessage`, `sqs:GetQueueUrl` | `campus-marketplace-events` |

Read it like a sentence (Lab 8): *"The accounts function may write its own logs, read one secret and send to
one queue."* If a bug is found in your code, an attacker still can't delete the queue, read other secrets or
start servers.

```bash
aws iam get-role-policy --role-name campus-accounts-lambda-role --policy-name campus-accounts-api-policy \
  --query "PolicyDocument.Statement[].Sid" --output table
```
> Floci stores IAM but doesn't enforce it; real AWS enforces every line. Say this honestly in the report.

### 6.2 Secrets Manager — `bash infra/02-secrets.sh`
Reads `infra/secrets.json` (git-ignored) and creates or updates `campus-marketplace/config`. It prints only the
key names as evidence:
```
keys: DATABASE_URL, JWT_SECRET, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, TURNSTILE_SECRET_KEY
```
Floci Dash → Secrets Manager → screenshot the secret **name** (never the value).

### 6.3 Your Lambda and routes
Steps 3–6 are run by teammates, or by anyone with `bash infra/deploy-all.sh`. Check **your** pieces:

```bash
source infra/config.sh
aws lambda get-function-configuration --function-name campus-accounts-api \
  --query "{runtime:Runtime,handler:Handler,service:Environment.Variables.SERVICE_NAME,secret:Environment.Variables.SECRET_ID}"
aws apigatewayv2 get-routes --api-id $API_ID --output text \
  --query "Items[?contains(RouteKey,'/auth') || contains(RouteKey,'/users') || contains(RouteKey,'/admin') || contains(RouteKey,'/health')].RouteKey"
curl -s $API_URL/api/health        # {"status":"ok","services":["accounts"],"runtime":"lambda","function":"campus-accounts-api",...}
curl -s $API_URL/api/health/db     # {"status":"ok","database":"reachable",...}
```

Your 12 routes: `GET /api/health` · `GET /api/health/db` · `POST /api/auth/register` · `POST /api/auth/login` ·
`GET /api/users/me` · `PATCH /api/users/me` · `PATCH /api/users/me/password` · `GET /api/admin/stats` ·
`GET /api/admin/reports` · `PATCH /api/admin/reports/{id}` · `GET /api/admin/users` ·
`PATCH /api/admin/users/{id}/status` (+ OPTIONS for each path, for the browser's CORS preflight).

### 6.4 CloudWatch — logging and monitoring (you lead this)
```bash
# every request of your function
aws logs tail /aws/lambda/campus-accounts-api --since 30m --format short

# the audit trail: who registered, who was suspended, which reports were reviewed
aws logs filter-log-events --log-group-name /aws/lambda/campus-accounts-api --filter-pattern AUDIT \
  --query "events[].message" --output text

# security alerts: try 11 wrong logins in a minute first
for i in $(seq 1 11); do curl -s -o /dev/null -w "%{http_code}\n" -X POST $API_URL/api/auth/login \
  -H "Content-Type: application/json" -d '{"email":"x@bue.edu.eg","password":"Wrong12345"}'; done | sort | uniq -c
#   → 10 × 401, 1 × 429
aws logs filter-log-events --log-group-name /aws/lambda/campus-accounts-api --filter-pattern SECURITY_ALERT \
  --query "events[].message" --output text
```
Example lines (one JSON object per line, searchable):
```
{"time":"…","level":"info","type":"AUDIT","event":"UserSuspended","userId":"…","adminId":"…","hiddenListings":1}
{"time":"…","level":"warn","type":"SECURITY_ALERT","kind":"RATE_LIMIT_EXCEEDED","limiter":"login","ip":"…","path":"/login"}
{"time":"…","level":"warn","type":"LOGIN_FAILED","email":"x@bue.edu.eg"}
```
**Rule:** passwords, tokens and secrets are never logged.

### 6.5 Use the deployed app
http://localhost:4566/campus-marketplace-web/index.html → register, log in, Profile, then (as admin)
Moderation and Users. **Your part of the demo video must use this URL, not localhost:5173.**

✅ **Checkpoint 6**: `bash infra/check.sh` → your lines (Lambda campus-accounts-api Active, Secret exists,
T1, T2, T5, T6) pass; the CloudWatch commands show AUDIT and SECURITY_ALERT lines.

---

## 7. Your tests

### 7.1 Unit tests (no database): `cd backend && npm test`
Yours: university e-mail domains (including the look-alike `fakebue.edu.eg` attack) · e-mail lower-casing ·
password rules (+ 72-byte limit) · UUID check against an SQL-injection string · admins can't be suspended
through a report · unknown moderation action → 400 · a sold listing can't be hidden.

### 7.2 API test table (copy into the report, fill in "Actual" and "Evidence")

| ID | Function | Scenario | Request | Expected |
|---|---|---|---|---|
| A-01 | A1 | Register normal | POST /api/auth/register (valid, test Turnstile token) | 201, user + token, row in `users` with `$2…` hash |
| A-02 | A1 | No Turnstile token | same without header | 403 BOT_CHECK_FAILED, no row |
| A-03 | A1 | Non-university e-mail | email `x@gmail.com` | 400, details.email |
| A-04 | A1 | Weak password + short name | password `123`, name `A` | 400, details for both fields |
| A-05 | A1 | Duplicate e-mail | register same e-mail again | 409 EMAIL_TAKEN |
| A-06 | A1 | Login normal | POST /api/auth/login | 200 + token |
| A-07 | A1 | Wrong password | wrong password | 401 INVALID_CREDENTIALS |
| A-08 | A1 | Unknown e-mail | unknown e-mail | 401, **same** message as A-07 |
| A-09 | A1 | Brute force | 11 wrong logins in 1 min | 10 × 401 then 429 + SECURITY_ALERT log |
| A-10 | A1 | Body not JSON | `{ this is not json` | 400 INVALID_JSON |
| A-11 | Auth | No token | GET /api/users/me | 401 AUTH_REQUIRED |
| A-12 | Auth | Tampered token | change one character of the token | 401 INVALID_TOKEN |
| A-13 | Auth | Student on admin route | GET /api/admin/reports with student token | 403 FORBIDDEN |
| A-14 | A2 | View profile | GET /api/users/me | 200 + stats |
| A-15 | A2 | Edit phone | PATCH /api/users/me `{phone}` | 200, other fields unchanged |
| A-16 | A2 | Privilege escalation | PATCH /api/users/me `{role:"admin"}` | 400, role unchanged in DB |
| A-17 | A2 | Change password, wrong current | PATCH …/password | 401 |
| A-18 | A2 | Change password, same as old | PATCH …/password | 409 SAME_PASSWORD |
| A-19 | A2 | Change password normal | PATCH …/password | 200; old password no longer logs in |
| A-20 | A3 | Queue | GET /api/admin/reports?status=open | 200, oldest first, with openReportCount |
| A-21 | A3 | Invalid status filter | ?status=banana | 400 |
| A-22 | A3 | Hide | PATCH /api/admin/reports/:id `{action:"hide"}` | 200; listing hidden; gone from search; all its reports actioned |
| A-23 | A3 | Review twice | same request again | 409 REPORT_ALREADY_REVIEWED |
| A-24 | A3 | Unknown report | random UUID | 404 REPORT_NOT_FOUND |
| A-25 | A3 | Invalid action | `{action:"delete"}` | 400 |
| A-26 | A3 | Dismiss restores | 3 reports auto-hide a listing → dismiss all 3 | listing `available` again |
| A-27 | A4 | Suspend cascade | PATCH /api/admin/users/:id/status `{status:"suspended",reason}` | 200; listings hidden; requests cancelled; reserved items freed |
| A-28 | A4 | Suspended user's old token | GET /api/users/me with token from before | 403 ACCOUNT_SUSPENDED |
| A-29 | A4 | Suspended user login | POST /api/auth/login | 403 ACCOUNT_SUSPENDED |
| A-30 | A4 | Suspend without reason | `{status:"suspended"}` | 400 details.reason |
| A-31 | A4 | Suspend yourself / an admin | own id / admin id | 409 CANNOT_CHANGE_SELF / CANNOT_SUSPEND_ADMIN |
| A-32 | A4 | Reactivate | `{status:"active"}` | 200; only suspension-hidden listings return |
| A-33 | A4 | Unknown user | random UUID | 404 USER_NOT_FOUND |
| A-34 | Cloud | Deployed health | GET $API_URL/api/health | 200, runtime lambda, function campus-accounts-api |
| A-35 | Cloud | Route not in gateway | DELETE $API_URL/api/users/me | 404 `{"message":"Not Found"}` from API Gateway |

Evidence = REST Client response screenshot + (for writes) the Neon row before/after.

---

## 8. Troubleshooting (Service A)

| Symptom | Fix |
|---|---|
| Register always 403 "bot check" | Site key and secret don't match (test + real mixed). Use both test keys |
| Register 400 "Only university e-mails" for a real student | `ALLOWED_EMAIL_DOMAINS` is wrong (no `@`, comma-separated). On Floci change `infra/config.sh`, rerun `bash infra/04-lambdas.sh` |
| Register 502 BOT_CHECK_UNAVAILABLE | the Lambda / your PC can't reach `challenges.cloudflare.com` (internet / Docker network) |
| 401 INVALID_TOKEN right after login on Floci | functions have different `JWT_SECRET`s: all three must read the same secret → rerun `02-secrets.sh` + `04-lambdas.sh` |
| Admin pages say 403 after making yourself admin | the old token still says `role: student` → log out, log in again |
| `CONFIG_SECRETS_FAILED` in your logs | Lambda can't reach Secrets Manager inside Floci → GUIDE.md §10 (`LAMBDA_AWS_ENDPOINT` or `SECRETS_MODE=env`) |
| 429 during your own testing | wait 60 s (login) / 10 min (register) or restart the backend (memory counter) |
| Suspend says 409 STATUS_UNCHANGED | the user is already suspended → reactivate instead |

---

## 9. Your individual contribution statement (draft)

> Replace `[…]` with your evidence. Every section is mandatory.

**Owned component and functions.** I owned Service A, Accounts and Moderation, deployed as the Lambda
function `campus-accounts-api`. I implemented four related functions: (1) secure registration and login,
restricted to university e-mails, with Turnstile bot protection, bcrypt and JWT; (2) profile management with
partial updates and password change; (3) the admin moderation queue with four decisions; (4) user management
with a suspension cascade. I also led authentication (the JWT middleware used by all services) and
logging/monitoring. [PR links]

**Frontend work.** Login, Register (with the Turnstile widget), Profile, Moderation (stats + queue) and Users
pages; `AuthContext` keeps the logged-in user and token; `ProtectedRoute` hides pages by role; all screens
show the API's confirmation and field-level error messages. [screenshots]

**Backend/API work.** 10 endpoints under `/api/auth`, `/api/users`, `/api/admin` (see API table), layered as
routes → controllers → services; middleware `requireAuth`, `requireRole`, `verifyTurnstile`, `rateLimit`.
[REST Client screenshots]

**Data operations.** Table `users` (create on register; read on login/auth/profile/admin search; update on
profile, password, role, status; search by name/e-mail). Read of `reports` with joins to `listings` and
`users`; updates on `reports`, `listings.status` and `requests.status` during moderation, using one
transaction for suspension. No deletes: accounts are suspended, not deleted, to keep moderation history. [Neon screenshots]

**Input validation and error handling.** Server-side validation of every field with per-field messages
(400); 401/403 for authentication and roles; 404 for unknown records; 409 for business-rule conflicts;
429 for rate limits; 502 when Cloudflare is unreachable; central error handler that never leaks stack traces.

**Tests.** Unit tests for e-mail domains, passwords and moderation rules (`npm test`); API tests A-01…A-35
with normal, invalid and security cases; cloud tests on the deployed URL. [test table]

**Integration work.** My JWT middleware protects every route of Services B and C and gives them `req.user`.
Reports from Service C feed my queue; my decisions change listing status (B) and cancel requests (C);
Service C's auto-moderation calls my `hideListing`; suspension cascades to B and C in one transaction.

**Cloud work (AWS services).** Lambda `campus-accounts-api`; API Gateway routes for my paths; IAM role with a
least-privilege policy; Secrets Manager for JWT, Turnstile and database secrets read at cold start;
CloudWatch Logs with structured AUDIT and SECURITY_ALERT lines. [CLI outputs / Floci Dash screenshots]

**Important technical decisions.** JWT (stateless, fits Lambda) checked against the database on every request
so suspensions apply instantly; bcryptjs instead of bcrypt because native binaries break on Lambda; timing-safe
login; PATCH with an allow-list of fields to stop mass assignment; `hidden_reason` column so reactivation
restores only what suspension hid; Turnstile fails closed.

**Difficulties and solutions.** [Write your real ones. Examples you may meet: the admin token kept the old
role until re-login; the Turnstile token being single-use, so the widget is reset after a failed submit;
CORS errors until the S3 website origin was added to `CORS_ORIGINS`; Lambda not reaching Secrets Manager
inside Floci.]

---

## 10. Live discussion: questions and answers

| Question | Short answer |
|---|---|
| Where is the password stored? | Nowhere. Only a bcrypt hash (salted, slow, cost 10) in `users.password_hash`. |
| What is inside your JWT? | `sub` (user id), `role`, `iat`, `exp` (2 h), `iss`. Signed with HS256 and `JWT_SECRET`. Readable but not changeable. |
| What if `JWT_SECRET` leaks? | Anyone could forge tokens. Rotate it in Secrets Manager → all old tokens become invalid → everyone logs in again. |
| Why check the database on every request if the JWT is valid? | So a suspended user is blocked immediately, not after the token expires. |
| Why does the wrong-e-mail answer look exactly like wrong-password? | So attackers can't discover which e-mails are registered (also timing-safe). |
| Can a student call an admin endpoint with Postman? | Yes, they can call it, but `requireRole('admin')` answers 403. Hiding buttons is only UX. |
| Can a bot skip the Turnstile widget and call the API directly? | It can call the API, but without a valid token from Cloudflare the server answers 403. |
| Why PATCH and not PUT for the profile? | Only some fields change. PUT means "replace the whole resource". |
| What happens to a reserved item when its buyer is suspended? | The request is cancelled and the item becomes available again (step 4 of the transaction). |
| Why is suspension a transaction? | All 4 updates succeed or none do; no half-suspended state. |
| What 3+ AWS services does your service use? | Lambda, API Gateway, IAM, Secrets Manager, CloudWatch Logs. |
| What does your IAM policy allow? | Write its own log group, read one secret, send to one queue. Nothing else, no `*`. |
| Why Secrets Manager and not environment variables? | Encrypted, access controlled by IAM, values not visible in the function's configuration; can be rotated. |
| What is a cold start? | First request to a new Lambda copy: loads code + reads the secret. Later requests reuse it. |
| Weak point of your rate limiter? | In-memory per Lambda copy. Fix: API Gateway throttling, WAF or a shared store. |
| How do you monitor your service? | CloudWatch Logs: JSON lines per request, AUDIT events, SECURITY_ALERT on rate-limit hits. Searched with `filter-log-events`. |

---

## 11. Final checklist

- [ ] `users` table + admin account on Neon (dev **and** main branch)
- [ ] PR 1–8 merged from **my** GitHub account, each with What / Why / How tested
- [ ] `npm test` passes; A-01…A-35 run locally with screenshots
- [ ] Marvel and Mostafa use my `requireAuth` on all their routes
- [ ] On Floci: `campus-accounts-api` Active, my routes listed, IAM policy shown, secret exists (names only)
- [ ] CloudWatch screenshots: request lines, AUDIT, SECURITY_ALERT
- [ ] My part of the demo video recorded on `http://localhost:4566/campus-marketplace-web/index.html`
- [ ] Individual contribution statement filled with real evidence and real difficulties
- [ ] I can answer every question in Section 10 without reading
- [ ] `git log -p | grep -iE "neon.tech|JWT_SECRET=.+|api_secret"` finds **nothing**
