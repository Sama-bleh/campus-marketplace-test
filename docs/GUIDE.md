# Campus Marketplace — the A-to-Z Guide

> Read this from top to bottom **once**, then use it as a checklist. Every phase ends with a
> ✅ **Checkpoint**. Do not start the next phase until the checkpoint passes. This follows the
> Lab 5 "local first" rule: if it does not work on your laptop, it will not work on the cloud.

**Contents**

0. [The big picture (read this first)](#0-the-big-picture)
1. [Install the tools](#1-install-the-tools)
2. [Create the free accounts](#2-create-the-free-accounts)
3. [GitHub: repository, branches, pull requests](#3-github-repository-branches-pull-requests)
4. [Database on Neon](#4-database-on-neon)
5. [Backend on your laptop](#5-backend-on-your-laptop)
6. [Frontend on your laptop + how it talks to the backend](#6-frontend-on-your-laptop--how-it-connects-to-the-backend)
7. [Deploy to Floci (AWS on your laptop)](#7-deploy-to-floci)
8. [Monitoring and evidence (CloudWatch, SQS)](#8-monitoring-and-evidence)
9. [Testing strategy](#9-testing-strategy)
10. [Troubleshooting](#10-troubleshooting)
11. [From Floci to real AWS (optional)](#11-from-floci-to-real-aws-optional)
12. [Writing the final report](#12-writing-the-final-report)
13. [Team plan: who does what, when](#13-team-plan)

---

## 0. The big picture

### 0.1 What changed since Milestone 1, and why

| Milestone 1 | Final version | Reason |
|---|---|---|
| Plain HTML/CSS/JS frontend | **React** (Vite) | You chose React; it is allowed by the requirements ("ReactJS can be used"). |
| Vercel for frontend + backend | **Floci**: S3 + API Gateway + Lambda | Requirements doc: *"deployed only on Vercel and Neon … will lose the deployment marks"* and *"each student must use a minimum of 3 AWS services in their own service"*. |
| 1 serverless function | **3 Lambda functions** (one per student) | Each student owns their own function, IAM role, log group and API routes = clear ownership + 3 AWS services each. |
| Feedback: *"Sama: login is not counted"* | Sama now owns **user management with a suspension cascade**, **change password**, **admin dashboard stats** | Real business logic that touches all three services. |
| Feedback: *"Marvel: mainly CRUD"* | Marvel now has a **status workflow**, **active-listing limit**, **edit lock while reserved**, **mark-sold completes the request**, **server-side image verification with Cloudinary** | Business rules, not just create/read/update/delete. |
| `PUT /api/users/me` | `PATCH /api/users/me` | Only some fields change → PATCH is the correct REST method (Lab 3 quick rule). |
| `/api/listings/mylistings` | `/api/listings/mine` | Shorter, still a noun. Update the report's API table. |

### 0.2 The architecture

```
                         ┌──────────────────────────── Floci (AWS emulator in Docker, port 4566) ───────────────────────────┐
  Student's browser      │                                                                                                    │
 ┌────────────────┐  ①   │  ┌──────────────────────┐                                                                          │
 │ React app      │◀─────┼──│ S3 bucket            │  campus-marketplace-web  (index.html + assets/*.js/*.css)                │
 │ (HTML/CSS/JS)  │      │  └──────────────────────┘                                                                          │
 │                │  ②   │  ┌──────────────────────┐   ③   ┌───────────────────────┐   IAM role A   ┌──────────────────────┐  │
 │ fetch() + JWT  │──────┼─▶│ API Gateway HTTP API │──────▶│ λ campus-accounts-api │──────────────▶│ Secrets Manager      │  │
 │                │ HTTPS│  │ 27 routes + OPTIONS  │       │ λ campus-listings-api │   IAM role B   │ campus-marketplace/  │  │
 │                │ JSON │  │ unknown route → 404  │       │ λ campus-requests-api │   IAM role C   │ config               │  │
 └───┬────────────┘      │  └──────────────────────┘       └──────┬───────┬────────┘                └──────────────────────┘  │
     │                   │                                   logs │       │ events ⑤                                         │
     │                   │                          ┌─────────────▼──┐  ┌─▼────────────────────────┐                             │
     │                   │                          │ CloudWatch Logs│  │ SQS campus-marketplace-  │                             │
     │                   │                          │ /aws/lambda/*  │  │ events (+ DLQ)           │                             │
     │                   │                          └────────────────┘  └──────────────────────────┘                             │
     │                   └────────────────────────────────────────┼───────────────────────────────────────────────────────────┘
     │ ⑥ photo upload (signed)                             ④ SQL over HTTPS/TLS          HTTPS
     ▼                                                            ▼                          ▼
 ┌────────────────────┐                                ┌────────────────────┐    ┌──────────────────────────┐
 │ Cloudinary (SaaS)  │◀───── verify / delete ─────────│ Neon Postgres      │    │ Cloudflare Turnstile     │
 │ listing photos     │       (Admin API, from λ B)    │ (DBaaS)            │    │ siteverify (from λ A)    │
 └────────────────────┘                                └────────────────────┘    └──────────────────────────┘
```

1. The browser downloads the React app from **S3**.
2. React calls the API with `fetch()`, JSON body and `Authorization: Bearer <JWT>`.
3. **API Gateway** checks the route and calls the Lambda that owns it (unknown route → 404, Lambda never runs).
4. Lambda (Express) validates, applies business rules and queries **Neon**.
5. Lambda writes logs to **CloudWatch** and publishes business events to **SQS**.
6. Photos go from the browser **straight to Cloudinary** with a signature made by the API.

### 0.3 Cloud model (copy the reasoning into the report)

- **Deployment model: public cloud** (AWS, emulated by Floci; Neon, Cloudinary, Cloudflare are public SaaS/DBaaS).
- **Service model: serverless (FaaS) + PaaS/DBaaS + SaaS**:
  - Frontend → static hosting on **S3** (no server at all).
  - Backend → **AWS Lambda** behind **API Gateway** (Function-as-a-Service): runs only when a request arrives, scales automatically, costs ~0 when nobody uses it (Lab 7, "Lambda is a taxi").
  - Database → **Neon** serverless Postgres (DBaaS).
  - Images / bot protection → **Cloudinary / Turnstile** (SaaS APIs).
- **Why it suits us**: traffic is spiky (end of semester), a student team cannot run servers 24/7, and Lambda's
  limits are fine for a marketplace. **Trade-offs** to mention: cold starts, 15-minute max runtime, no local
  disk (that is why photos go to Cloudinary and data to Neon), and in-memory rate limiting is per Lambda copy.

### 0.4 AWS services per student (requirement: at least 3 each)

| Student | Service | AWS services they configure & explain |
|---|---|---|
| **Sama** | A. Accounts & Moderation | **Lambda** `campus-accounts-api` · **API Gateway** routes `/api/auth/*`, `/api/users/*`, `/api/admin/*` · **IAM** role `campus-accounts-lambda-role` · **Secrets Manager** (`JWT_SECRET`, Turnstile secret) · **CloudWatch Logs** (audit trail of admin actions) |
| **Marvel** | B. Listings & Search | **Lambda** `campus-listings-api` · **API Gateway** routes `/api/listings/*`, `/api/uploads/*` · **S3** website bucket (React build) · **IAM** role · **CloudWatch Logs** |
| **Mostafa** | C. Requests, Messaging & Reports | **Lambda** `campus-requests-api` · **API Gateway** routes `/api/requests/*`, `/api/reports` · **SQS** event queue + dead-letter queue · **IAM** role · **CloudWatch Logs** |

### 0.5 How the code is organised (and why)

```
campus-marketplace/
├── backend/
│   ├── db/schema.sql            ← all tables, constraints, indexes (run once in Neon)
│   ├── db/make-admin.sql        ← promote one account to admin
│   ├── src/
│   │   ├── server.js            ← LOCAL entry: app.listen(3000)
│   │   ├── lambda.js            ← CLOUD entry: Lambda handler (serverless-http)
│   │   ├── app.js               ← builds Express; mounts only the services named in SERVICE_NAME
│   │   ├── config/index.js      ← loads secrets (.env locally, Secrets Manager on Lambda)
│   │   ├── db/index.js          ← the only file that talks to Neon
│   │   ├── db/mappers.js        ← snake_case rows → camelCase JSON
│   │   ├── middleware/          ← auth (JWT), turnstile, rateLimit, common (headers, logs, errors)
│   │   ├── rules/marketplaceRules.js ← ALL business rules as pure functions (unit tested)
│   │   ├── routes/              ← accounts.js (A) · listings.js (B) · requests.js (C)
│   │   ├── controllers/         ← accountsController (A) · listingsController (B) · requestsController (C)
│   │   ├── services/            ← authService, adminService, moderationService (A)
│   │   │                          listingService, cloudinaryService (B)
│   │   │                          requestService, reportService (C)
│   │   └── utils/               ← AppError, validators, logger, events (SQS)
│   ├── tests/                   ← node:test unit tests (npm test)
│   └── scripts/zip.js           ← builds lambda.zip
├── frontend/
│   ├── index.html               ← loads Turnstile script + React
│   ├── src/main.jsx             ← HashRouter + AuthProvider
│   ├── src/App.jsx              ← navbar + routes
│   ├── src/config.js            ← API address (from .env.development / .env.production)
│   ├── src/api/client.js        ← THE bridge to the backend (every fetch() is here)
│   ├── src/context/AuthContext.jsx ← who is logged in
│   ├── src/components/          ← ui.jsx, Turnstile.jsx, ListingCard.jsx
│   └── src/pages/               ← Login, Register, Profile, AdminReports, AdminUsers (A)
│                                  Browse, ListingDetails, ListingForm, MyListings (B)
│                                  MyRequests, RequestThread (C)
├── infra/                       ← Floci/AWS scripts 01 … 06, deploy-all, check, destroy
└── docs/                        ← this guide, api-contract.md, api-tests.http
```

**The layered backend (Lab 4)** — every request goes through the same layers:

```
HTTP request
  → route        (routes/*.js)       which METHOD + PATH, which middleware
  → middleware   (requireAuth …)     is there a valid JWT? is the user an admin?
  → controller   (controllers/*.js)  validate input → 400; choose status code
  → rule         (rules/*.js)        is this allowed by the business rules? → 403/404/409
  → service      (services/*.js)     SQL on Neon, Cloudinary, SQS
  → JSON response
Errors anywhere → errorHandler → { "error": { code, message, details } }
```

Why this matters: a teammate can change *how* data is stored without touching routes or controllers, and you
can test the rules without a database.

---

## 1. Install the tools

Every team member does this on their own laptop.

| Tool | Why | Check it works (in Git Bash) |
|---|---|---|
| **Node.js 20 or newer** (LTS) — nodejs.org | runs the backend, builds React | `node -v` → v20+ |
| **Git for Windows** (includes **Git Bash**) | version control + the shell used in Labs 7–8 | `git --version` |
| **VS Code** + extension **REST Client** | editor + API tests (`docs/api-tests.http`) | – |
| **Docker Desktop** | runs Floci | `docker info --format "{{.ServerVersion}}"` |
| **AWS CLI v2** | talks to Floci exactly like to real AWS | `aws --version` → aws-cli/2.x |

> ⚠️ **Put the project in a simple path**, for example `C:\dev\campus-marketplace`.
> Paths with spaces or non-English letters (like `سطح المكتب`) break some command-line tools.

**AWS CLI profile for Floci** (skip if you already did it in Lab 6/7 — test with the last command):

```bash
aws configure set aws_access_key_id test --profile floci
aws configure set aws_secret_access_key test --profile floci
aws configure set region us-east-1 --profile floci
aws configure set endpoint_url http://localhost:4566 --profile floci
AWS_PROFILE=floci aws sts get-caller-identity --query Account --output text   # (after Floci is started) → 000000000000
```

✅ **Checkpoint 1**: all five checks print a version.

---

## 2. Create the free accounts

Sign in with GitHub wherever possible. **Never** enter a payment card (Lab 5 "Free Accounts Only").

### 2.1 Neon (database) — owner: Mostafa (shared task "Database setup")
1. neon.com → sign up with GitHub → Free plan.
2. New project **campus-marketplace**, region **US East** (or the closest), Postgres default version.
3. Keep this tab open; Phase 4 continues here.

### 2.2 Cloudinary (photos) — owner: Marvel (shared task "External API integration")
1. cloudinary.com → free account.
2. Dashboard → **API Keys**: note **Cloud name**, **API key**, **API secret**.
   - Cloud name and API key are public. **API secret is a password** → only in `.env` / Secrets Manager.
3. Settings → **Security** → make sure *"Restrict unsigned uploads"* / unsigned upload presets are **off**. We only
   allow **signed** uploads, so strangers cannot fill your account.

### 2.3 Cloudflare Turnstile (bot check) — owner: Sama
1. dash.cloudflare.com → free account → **Turnstile** → **Add widget**, name `campus-marketplace`,
   hostname `localhost`, mode **Managed**.
2. For the whole project you can use Cloudflare's **official test keys** (our site runs on `localhost` both
   locally and on Floci):
   - site key (frontend) `1x00000000000000000000AA` — always passes
   - secret key (backend) `1x0000000000000000000000000000000AA` — accepts the dummy token
3. In the report, explain: *the widget alone protects nothing; the API verifies every token with Cloudflare
   (`middleware/turnstile.js`) and fails closed if the secret is missing* (Lab 5, Part O1).

✅ **Checkpoint 2**: you have a Neon project, Cloudinary keys, and know the Turnstile test keys.

---

## 3. GitHub: repository, branches, pull requests

### 3.1 Create the repository (one person, e.g. Marvel as deployment lead)
1. GitHub → New repository **campus-marketplace** → **public** (or private + invite the module leader). No README.
2. Copy this whole project folder to `C:\dev\campus-marketplace`, then in Git Bash:

```bash
cd /c/dev/campus-marketplace
git init
git branch -M main
git add .
git status            # READ IT: there must be NO .env, NO secrets.json, NO node_modules
git commit -m "Project skeleton: backend, frontend, infra, docs"
git remote add origin https://github.com/YOUR-USER/campus-marketplace.git
git push -u origin main
```

3. Settings → Collaborators → invite the other two members (and the module leader if private).
4. Settings → Branches → **Add branch protection rule** for `main`: *Require a pull request before merging*
   (1 approval). Now nobody can push directly to `main` (exactly what Milestone 1 promised).

### 3.2 Daily workflow for each member

```bash
git checkout main && git pull                     # always start from the newest main
git checkout -b feature/b-search-filters          # <service letter>-<topic>
# ... edit, test locally ...
git add backend/src/services/listingService.js frontend/src/pages/Browse.jsx
git commit -m "B: add price range and condition filters to search"
git push -u origin feature/b-search-filters
```

Then on GitHub: **Compare & pull request** → describe what/why/how tested → a teammate reviews → **Merge**.

> **Very important for marks — "Unequal contribution":** each student must commit **their own service from
> their own GitHub account**. Because I generated the starting code, do this:
> 1. Push the skeleton once (3.1).
> 2. Each member then **re-types / reworks and commits their own service** in small commits on their own
>    branches (routes → controller → service → page → tests), explaining each in the PR description.
> 3. Make sure you can explain every line of your service in the live discussion. The comments in the code are
>    there to help you learn it.

✅ **Checkpoint 3**: everyone can clone, create a branch, push, and open a PR.

---

## 4. Database on Neon

### 4.1 Two branches: `main` (cloud) and `dev` (laptops)
Neon can copy a database like Git copies code. Neon Console → **Branches** → **Create branch** `dev` from `main`.
- Laptops use the **dev** branch connection string → you can break test data without touching the demo data.
- The cloud (Floci) uses the **main** branch.
This is a real cloud best practice: separate environments, same schema.

### 4.2 Create the tables
Neon Console → **SQL Editor** → choose branch **main** → paste the whole of `backend/db/schema.sql` → **Run**.
Repeat for branch **dev**.

What you just created (explain this in the report's data-model section):
- 5 tables with **foreign keys** (`listings.seller_id → users.id`, …).
- **CHECK constraints** repeat the API validation inside the database (Lab 5: *"even a bug in the API cannot
  store an invalid status"*).
- **Partial unique index** `uq_one_active_request_per_listing`: the database itself refuses a second active
  request on the same listing → the business rule *"reserved listings cannot be reserved again"* holds even if
  two buyers click at the same millisecond.
- **Indexes** for search (`status, category, price`) and for "my requests".

### 4.3 Copy the connection strings
Dashboard → **Connect** → keep **Connection pooling ON** → copy. You need two strings (main and dev).
They contain a password: never paste them into code, chat, screenshots or GitHub issues.

✅ **Checkpoint 4**: Neon → Tables shows `users, listings, requests, messages, reports` on both branches.

---

## 5. Backend on your laptop

### 5.1 Configure

```bash
cd backend
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"   # → paste as JWT_SECRET
```

Open `backend/.env` and fill in: `DATABASE_URL` (the **dev** branch), `JWT_SECRET`, the three Cloudinary values,
and `ALLOWED_EMAIL_DOMAINS` (**your university's real e-mail domain**, e.g. `bue.edu.eg`; several are allowed
comma-separated). Keep the Turnstile **test** secret.

Check that git ignores it: `git check-ignore -v .env` must print a line (Lab 4).

### 5.2 Install, test, run

```bash
npm install
npm test          # 32 business-rule tests → "pass 32, fail 0"
npm run dev       # → Campus Marketplace API running on http://localhost:3000
```

Open in the browser:
- http://localhost:3000/api/health → `{"status":"ok",…,"runtime":"pc"}` (no database needed)
- http://localhost:3000/api/health/db → `{"status":"ok","database":"reachable"}` (proves `DATABASE_URL` works)

> **Reading the two health checks (Lab 5):** if `/api/health` works but `/api/health/db` fails, the code is fine
> and the database settings are wrong.

### 5.3 Test the API alone (before any frontend)
1. Open `docs/api-tests.http` in VS Code. Change the two e-mails to your university domain.
2. Click **Send Request** on T01 → T16 one by one and compare with the expected result in each title.
3. Create your admin: register an account (T06), then run `backend/db/make-admin.sql` with that e-mail in the
   Neon SQL Editor (dev branch). Log in again to get a token that carries the admin role.

### 5.4 Understand one request end to end (you WILL be asked this)
`POST /api/requests` (buyer clicks "Send request"):
1. `routes/requests.js` → `requireAuth` verifies the JWT and loads the user from Neon (401/403).
2. `requestsController.create` validates `listingId` is a UUID and `message` is 1–1000 chars (400).
3. `requestService.create` loads the listing; `rules.canRequest` → 404 hidden, 403 own listing, 409 reserved.
4. **One SQL statement** reserves the listing `WHERE status='available'`, inserts the request and the first
   message. If another buyer won the race, 0 rows → 409.
5. `publishEvent('RequestCreated')` → CloudWatch log line + SQS message.
6. `201 Created` + `Location: /api/requests/<id>` + JSON.

✅ **Checkpoint 5**: both health checks are 200; T01–T16 give the expected codes; you have an admin account.

---

## 6. Frontend on your laptop + how it connects to the backend

### 6.1 Run it (second terminal; keep the backend running)

```bash
cd frontend
npm install
npm run dev       # → http://localhost:5173
```

### 6.2 How the frontend and backend are "merged" (the integration explained)

They are **two separate programs** that talk over HTTP — exactly like Lab 5, just with React:

| Piece | Where | What it does |
|---|---|---|
| API address | `frontend/.env.development` → `VITE_API_BASE_URL=http://localhost:3000` | Vite puts this into `src/config.js` at build time. For the cloud, `.env.production` holds the API Gateway URL. Same code, different address — like Lab 5's `config.js`. |
| One request helper | `src/api/client.js` → `apiRequest()` | Adds `Content-Type`, adds `Authorization: Bearer <token>`, turns non-2xx answers into an `ApiError` with the API's message and field details. **No page calls `fetch` directly.** |
| Login state | `src/context/AuthContext.jsx` | Stores the JWT in `localStorage`, calls `GET /api/users/me` on page load, logs out on any 401. |
| Pages | `src/pages/*.jsx` | Call `listingsApi.search(...)`, `requestsApi.create(...)` etc. and show data / success / error messages. |
| CORS | `backend/src/app.js` | The browser blocks a page on `localhost:5173` from reading answers from `localhost:3000` **unless** the API says that origin is allowed. `CORS_ORIGINS` lists the allowed origins (local site + Floci site). |
| Route protection | `ProtectedRoute` (frontend) + `requireAuth/requireRole` (backend) | Frontend hides pages for a nicer UX; the **backend** is the real security (Lab 1/3 trust boundary). |

**Photo upload (3 steps, the "signed direct upload" pattern):**
```
ListingForm ──POST /api/uploads/signatures──▶ API (signs with CLOUDINARY_API_SECRET)
ListingForm ──POST file + signature──────────▶ api.cloudinary.com  → { secure_url, public_id }
ListingForm ──POST /api/listings {…, images}─▶ API verifies each image with Cloudinary's Admin API, then saves
```
Why: Lambda/API Gateway are bad at carrying big files (size limits, cost per millisecond) and Lambda has no
permanent disk; the secret never reaches the browser.

**Turnstile on register:** `<Turnstile>` draws the widget → token → sent as header `X-Turnstile-Token` →
`middleware/turnstile.js` asks Cloudflare → only then the account is created.

**Messages "live" update:** `RequestThread.jsx` polls `GET /api/requests/:id/messages` every 5 seconds.
Lambda cannot hold WebSocket connections open; polling is the simple serverless-friendly choice.

### 6.3 Full local scenario (do it with two browsers, e.g. Chrome + Edge, two accounts)
1. Register seller and buyer (university e-mails). Try a gmail address → clear error.
2. Seller: **Sell** → fill the form, add 2 photos → Publish → details page shows photos from Cloudinary.
3. Buyer: **Browse** → search the title, filter by category/price → open it → **Send request**.
4. Seller: **Requests → Received** → Messages → reply → **Accept** → listing page → **Mark as sold**.
5. Buyer: the thread now says *closed (completed)*.
6. Buyer: report another listing. Log in as admin → **Moderation** → **Hide listing** → it disappears from search.
7. Admin → **Users** → suspend the seller → seller is logged out on next click and cannot log in.
8. Open **DevTools → Network** and watch the requests: `OPTIONS 204` then `POST 201` (Lab 5 Part 7).

✅ **Checkpoint 6**: the full scenario works locally, the Network tab shows the expected codes, `git status` shows no secrets.

---

## 7. Deploy to Floci

> Floci = AWS on your laptop (Docker). Same commands and ideas as real AWS, no bill (Lab 7).
> All commands below run in **Git Bash** from the project root.

### 7.1 Start Floci
1. Copy `infra/floci/docker-compose.yml` from your **Lab 7/8 project** into `infra/floci/` (see `infra/floci/README.md`).
2. Start Docker Desktop, wait for *Engine running*, then:

```bash
docker compose -f infra/floci/docker-compose.yml up -d
export AWS_PROFILE=floci MSYS_NO_PATHCONV=1
aws sts get-caller-identity --query Account --output text      # → 000000000000
```
Floci Dash: http://localhost:4566/_floci/ui (Region us-east-1, Connected).

### 7.2 Put the secrets in a file the scripts can read

```bash
cp infra/secrets.example.json infra/secrets.json
```
Fill it with the **Neon main-branch** URL, the JWT secret, Cloudinary values, the Turnstile test secret.
`infra/secrets.json` is in `.gitignore` → check with `git check-ignore -v infra/secrets.json`.

Also open `infra/config.sh` and set `ALLOWED_EMAIL_DOMAINS` to your university domain.

### 7.3 Run the steps one by one (first time) — understand each

| Step | Command | Creates | Check it (Way A = Floci Dash, Way B = CLI) |
|---|---|---|---|
| 1 | `bash infra/01-iam.sh` | 3 IAM roles + least-privilege inline policies | `aws iam get-role-policy --role-name campus-listings-lambda-role --policy-name campus-listings-api-policy` |
| 2 | `bash infra/02-secrets.sh` | Secrets Manager secret `campus-marketplace/config` | Dash → Secrets Manager. Script prints the key **names** only |
| 3 | `bash infra/03-sqs-logs.sh` | SQS queue + DLQ, 3 CloudWatch log groups | Dash → SQS / CloudWatch Logs |
| 4 | `bash infra/04-lambdas.sh` | `backend/lambda.zip` → 3 Lambda functions | Dash → Lambda: 3 functions, handler `src/lambda.handler` |
| 5 | `bash infra/05-api-gateway.sh` | HTTP API, 3 integrations, all routes, `$default` stage, invoke permissions | CLI only (Dash shows only REST APIs — Lab 7 note): `aws apigatewayv2 get-routes --api-id $API_ID --query "Items[].RouteKey" --output table` |
| 6 | `bash infra/06-frontend.sh` | builds React with the API URL, uploads `dist/` to S3 | Dash → S3 → `campus-marketplace-web` |
| ✓ | `bash infra/check.sh` | runs 16 checks (health, DB, 401s, 404 from gateway, CORS, website) | must end with `0 failed` |

Later (after code changes) just run `bash infra/deploy-all.sh` — every script is safe to run again.
After changing **only** backend code: `bash infra/04-lambdas.sh`. After **only** frontend: `bash infra/06-frontend.sh`.

`API_ID`, `API_URL`, `WEBSITE_URL` are saved in `infra/.build/vars.sh`. In a new Git Bash window:
`source infra/config.sh` brings them back.

### 7.4 Open the deployed app
- API: `http://<API_ID>.execute-api.localhost.floci.io:4566/api/health` → `"runtime":"lambda"`
- Website: **http://localhost:4566/campus-marketplace-web/index.html** (type `localhost`, not `127.0.0.1`)
- Repeat the full scenario from 6.3 **on this URL**. This is what the demo video must show (not localhost:5173).

### 7.5 What each design choice means on the cloud
- **HashRouter** → URLs like `index.html#/listings/123`. S3 has no server to send every path to
  `index.html`, so with normal URLs a refresh would be 404.
- **Vite `base: './'`** → assets load from `./assets/...`, which works under the `/campus-marketplace-web/` sub-path.
- **CORS_ORIGINS** contains `http://localhost:4566` (the S3 website origin) and `http://localhost:5173` (dev).
- **One zip, three functions**: `SERVICE_NAME` decides which routes each function mounts, so even if someone
  calls the listings function with an admin path, it answers 404.

✅ **Checkpoint 7**: `check.sh` → 0 failed; the full scenario works on the S3 URL.

---

## 8. Monitoring and evidence

```bash
# Live logs of one function (one JSON line per request + AUDIT lines)
aws logs tail /aws/lambda/campus-requests-api --since 15m --format short

# Only the audit trail (who did what)
aws logs filter-log-events --log-group-name /aws/lambda/campus-accounts-api --filter-pattern AUDIT \
  --query "events[].message" --output text

# Events waiting in SQS (Lab 8, S7)
source infra/config.sh
aws sqs get-queue-attributes --queue-url "$QUEUE_URL" --attribute-names ApproximateNumberOfMessages
aws sqs receive-message --queue-url "$QUEUE_URL" --max-number-of-messages 5 --query "Messages[].Body"
```

Screenshots to collect into `evidence/` (for the report): Floci Dash Lambda list, S3 bucket, SQS messages,
CloudWatch log lines, `get-routes` table, `check.sh` output, Neon tables with rows, DevTools Network (OPTIONS 204
→ POST 201), and Postman/REST Client responses for each test ID.

**Honest note for "Limitations":** the SQS queue currently has **no consumer** (same as Lab 8). Improvement: a
4th Lambda triggered by SQS that sends e-mail notifications ("You received a request").

---

## 9. Testing strategy

| Level | What | How | Where |
|---|---|---|---|
| 1. Unit | business rules & validators (no DB, no network) | `cd backend && npm test` | `backend/tests/*.test.js` (32 tests) |
| 2. API (each service alone) | every endpoint, normal + invalid + security cases | REST Client / Postman against **local** API | `docs/api-tests.http` T01–T39 |
| 3. Integration | cross-service flows (request reserves listing; sold completes request; reports auto-hide; suspension cascade) | REST Client + checking rows in Neon | scenario in 6.3 |
| 4. End-to-end UI | the real React app, two browsers | manual, DevTools open | 6.3 locally, then 7.4 on Floci |
| 5. Cloud | deployment itself: routes, CORS, gateway 404, health, website | `bash infra/check.sh` | after every deploy |
| 6. Security | no token / fake token / expired → 401; student on admin route → 403; other user's listing → 403; SQL injection in search; `<script>` in a title shows as text; secrets not in repo (`git log -p | grep -i neon.tech` finds nothing) | REST Client + browser | T11, T12, T16, T21, T24 |

**Test table format for the report** (one row per test, at least normal + invalid per functionality):

| ID | Service | Scenario | Input | Expected | Actual | Pass/Fail | Evidence |
|---|---|---|---|---|---|---|---|
| C-03 | C | Second buyer requests a reserved item | POST /api/requests, same listingId | 409 LISTING_RESERVED, DB unchanged | 409 … | Pass | fig. 14 |

---

## 10. Troubleshooting

| Symptom | Cause → Fix |
|---|---|
| `Could not start: Missing required configuration: DATABASE_URL` | `backend/.env` missing/empty → 5.1 |
| `/api/health` OK, `/api/health/db` 500 | wrong `DATABASE_URL`, or (on Floci) Lambda cannot reach the internet / cannot read the secret → `aws logs tail /aws/lambda/campus-accounts-api --since 10m` |
| Logs show `CONFIG_SECRETS_FAILED` | Lambda cannot reach Secrets Manager inside Floci. Either set `LAMBDA_AWS_ENDPOINT` in `infra/config.sh` (the Docker-internal Floci address from your Lab 6/7 project) and rerun `04-lambdas.sh`, or run `SECRETS_MODE=env bash infra/04-lambdas.sh` (secrets as Lambda env vars – mention it as a limitation) |
| Logs show `EVENT_PUBLISH_FAILED` | same as above for SQS. The app keeps working (events are best effort) |
| Browser: *blocked by CORS policy* | page origin not in `CORS_ORIGINS` (no trailing `/`!), or you opened `127.0.0.1` instead of `localhost` → fix `infra/config.sh`, rerun `04-lambdas.sh` |
| Website shows *Cannot reach the server* | built with the wrong API URL → rerun `06-frontend.sh`, then **Ctrl+F5** |
| Website is blank, Console shows 404 for `/assets/...` | `base: './'` missing in `vite.config.js` |
| Website has no styling | CSS content type wrong → `06-frontend.sh` re-uploads with `text/css` |
| `{"message":"Not Found"}` | API Gateway has no such route → add it to `ROUTES_*` in `05-api-gateway.sh` and rerun |
| `{"error":{"code":"ROUTE_NOT_FOUND"}}` | route exists in the gateway but points at the wrong function (wrong `ROUTES_*` list) |
| Paths become `C:/Program Files/Git/api/...` | `export MSYS_NO_PATHCONV=1` (config.sh does it) |
| Register always says bot check failed | frontend uses the real site key with the test secret (or the opposite). Use both test keys, or both real keys |
| Photo upload: *Invalid Signature* | the PC clock is wrong, or `CLOUDINARY_API_SECRET` does not match the cloud name |
| `413 IMAGE_TOO_LARGE` / `415` | expected: photo > 5 MB / not JPG-PNG-WEBP |
| `401 TOKEN_EXPIRED` after 2 hours | expected; log in again (change `JWT_EXPIRES_IN` if you want) |
| Lambda: `Cannot find module` | the zip was built without `node_modules` → `cd backend && npm run zip` and check the size (~5 MB) |

---

## 11. From Floci to real AWS (optional)

Only if a member already has an AWS account (Lab 7 Part 6). Code stays the same; settings change:

| | Floci | Real AWS |
|---|---|---|
| Account / keys | `000000000000`, `test` | your account, real keys in `~/.aws/credentials` |
| `ACCOUNT_ID` in config.sh | 000000000000 | output of `aws sts get-caller-identity` |
| Permissions | stored, not checked | **enforced** → our least-privilege roles matter; add `logs:CreateLogGroup` if you skip step 3 |
| API URL | built by us `…localhost.floci.io:4566` | `ApiEndpoint` from `aws apigatewayv2 get-api` (HTTPS) |
| Bucket | `campus-marketplace-web` | globally unique, e.g. `campus-marketplace-web-team21`; turn off *Block public policy* for this bucket and add a public-read `s3:GetObject` bucket policy; enable static website hosting |
| `WEBSITE_ORIGIN` / CORS | `http://localhost:4566` | `http://<bucket>.s3-website-us-east-1.amazonaws.com` |
| Turnstile | test keys | real keys, widget hostname = the website host |
| Cost | free | pay per use → `bash infra/destroy.sh` when finished |

---

## 12. Writing the final report

Map every required section to something in this repo:

| Report section | Use |
|---|---|
| Problem definition | Milestone 1 §1.1–1.3 (plus scope: in = the 3 services; out = payments, delivery, mobile app, real-time chat) |
| Architecture diagram + cloud model | §0.2 / §0.3 of this guide (redraw with draw.io, label S3, API Gateway, Lambda×3, Secrets Manager, SQS, CloudWatch, IAM, Neon, Cloudinary, Turnstile) |
| Service/API list | `docs/api-contract.md` (method, sends, validates, success, errors) |
| Data model + ER diagram | `backend/db/schema.sql` + table in api-contract.md (who does C/R/U/D/Search) |
| Methodology | §0.5 layers, §3 Git workflow, §9 testing, §7 deployment |
| External integration | Cloudinary (signed upload + Admin API verification + delete), Turnstile (server verification, fail closed); keys in Secrets Manager / `.env` |
| Deployment approach | §7 table + `check.sh` output + website URL screenshots |
| GitHub | repo link, branch list, merged PRs, Insights → Contributors |
| Testing | §9 table with IDs from `docs/api-tests.http` + unit test output |
| Limitations | SQS without consumer; in-memory rate limiter per Lambda copy; polling instead of WebSockets; JWT in localStorage (XSS trade-off, mitigated by React escaping); orphan Cloudinary uploads if a user abandons the form; Floci emulates ECS/IAM without enforcement; single-region Neon |

**Individual contribution statement (each student)** — at least three related functions:

- **Sama (A):** register + login with university e-mail, bcrypt, JWT, Turnstile, rate limiting · profile + change password · moderation queue with 4 decisions · user suspension/reactivation **cascade** · admin stats. AWS: Lambda, API Gateway routes, IAM role, Secrets Manager, CloudWatch audit logs.
- **Marvel (B):** create listing with signed Cloudinary upload + server-side verification (413/415/502) · search/filter/sort/paginate · edit (locked while reserved) / mark sold (completes request) / delete (photos removed) · active-listing limit. AWS: Lambda, API Gateway routes, S3 website, IAM, CloudWatch.
- **Mostafa (C):** atomic purchase request (race-condition safe) · accept/decline/cancel workflow releasing the listing · message threads with privacy + closed threads · reports with duplicate prevention and **auto-hide** at 3 reporters. AWS: Lambda, API Gateway routes, SQS + DLQ, IAM, CloudWatch.

---

## 13. Team plan

| Week | Sama (A) | Marvel (B) | Mostafa (C) |
|---|---|---|---|
| 1 | GitHub repo rules, Turnstile, auth middleware (everyone depends on it) | Cloudinary account, frontend skeleton (Vite, routing, `api/client.js`) | Neon project + branches + `schema.sql`, `db/index.js` |
| 2 | register/login/profile + pages | listings CRUD + search + pages | requests + messages + pages |
| 3 | admin queue + suspension + admin pages | image verification, status workflow, My listings | reports + auto-hide, My requests |
| 4 | Floci: IAM (01), Secrets (02) | Floci: Lambdas (04), S3 website (06) | Floci: SQS/logs (03), API Gateway (05) |
| 5 | **All:** end-to-end tests on Floci, fill the test table, screenshots, demo video (≤ 5 min, cloud URL), report, rehearse explaining your own code |

**Golden rules:** local first → then cloud · small commits, one PR per feature · never commit secrets ·
every error the user can cause shows a clear message · you must be able to explain every line of *your* service.
