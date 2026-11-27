# Campus Marketplace (Team 21)

University students buy and sell used items (electronics, furniture, calculators, study notes).
Students post listings with photos, search, send purchase requests, chat inside the request and
report bad listings; admins moderate reports and suspend users.

| Layer | Technology | Cloud service |
|---|---|---|
| Presentation | React 18 + Vite (HashRouter) | Amazon S3 static website (Floci) |
| Application | Node.js + Express 5, 3 services | API Gateway HTTP API → 3 AWS Lambda functions (Floci) |
| Data | PostgreSQL | Neon (serverless Postgres) |
| External | Cloudinary (photos), Cloudflare Turnstile (bot check) | SaaS APIs |
| Supporting | IAM roles, Secrets Manager, SQS (+DLQ), CloudWatch Logs | Floci |

| Service | Owner | Lambda | Main code |
|---|---|---|---|
| A. Accounts & Moderation | Sama Yassir | `campus-accounts-api` | `backend/src/**/accounts*`, `authService`, `adminService`, `moderationService` |
| B. Listings & Search | Marvel Emad | `campus-listings-api` | `backend/src/**/listings*`, `listingService`, `cloudinaryService` |
| C. Requests, Messaging & Reports | Mostafa Makram | `campus-requests-api` | `backend/src/**/requests*`, `requestService`, `reportService` |

## Quick start (local)

```bash
# 1. backend  (Terminal 1)
cd backend
cp .env.example .env        # then fill in DATABASE_URL, JWT_SECRET, Cloudinary keys
npm install
npm test                    # 32 unit tests of the business rules
npm run dev                 # http://localhost:3000/api/health

# 2. frontend (Terminal 2)
cd frontend
npm install
npm run dev                 # http://localhost:5173
```

Database: run `backend/db/schema.sql` once in the Neon SQL Editor.

## Deploy to Floci

```bash
docker compose -f infra/floci/docker-compose.yml up -d
cp infra/secrets.example.json infra/secrets.json   # fill in real values (git-ignored)
bash infra/deploy-all.sh
```

Full step-by-step walkthrough: **[docs/GUIDE.md](docs/GUIDE.md)** · API reference: **[docs/api-contract.md](docs/api-contract.md)**

## Repository structure

```
backend/    Express API: routes -> controllers -> services -> Neon   (src/lambda.js = Lambda entry)
frontend/   React app (pages per service, api/client.js = the only place that calls the API)
infra/      Floci/AWS deployment scripts (IAM, Secrets Manager, SQS, Lambda, API Gateway, S3)
docs/       Guide, API contract, REST Client tests, evidence
```

Branching: `main` is always deployable. Each member works on `feature/<service-letter>-<topic>`
(e.g. `feature/b-listing-search`) and merges through a reviewed pull request.
