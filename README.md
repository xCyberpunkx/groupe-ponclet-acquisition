# Groupe Poncelet — Acquisition Target Scoring

A full-stack TypeScript application for evaluating small and medium-sized businesses as potential acquisition targets. The application imports company data from CSV, evaluates configurable acquisition criteria, preserves every calculation as an immutable historical record, enforces entity-level access on the server, and provides a Next.js dashboard for reviewing companies and their scoring history.

> **Assignment scope:** the external company registry is deliberately simulated. Successful registry responses are synthetic demonstration values and must not be treated as verified company information.

## Contents

- [Business objective](#business-objective)
- [Scoring model](#scoring-model)
- [Architecture](#architecture)
- [Technology choices](#technology-choices)
- [Project structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Environment configuration](#environment-configuration)
- [Run the application](#run-the-application)
- [Database migrations and initial CSV import](#database-migrations-and-initial-csv-import)
- [Demo users and authorization](#demo-users-and-authorization)
- [Provenance and historical calculations](#provenance-and-historical-calculations)
- [Synthetic registry enrichment](#synthetic-registry-enrichment)
- [REST API](#rest-api)
- [Frontend dashboard](#frontend-dashboard)
- [Testing and quality checks](#testing-and-quality-checks)
- [Known limitations and technical trade-offs](#known-limitations-and-technical-trade-offs)
- [Future improvements](#future-improvements)
- [Bonus A — Enriching 50,000 companies](#bonus-a--enriching-50000-companies)
- [Bonus B — Validating AI-generated classifications](#bonus-b--validating-ai-generated-classifications)

## Business objective

Groupe Poncelet needs a consistent way to assess potential SME acquisition targets against five business criteria. The application supports two fictional business entities and a small demonstration dataset of five companies. Users can review the companies belonging to their entity, inspect each criterion and its source, consult earlier calculations, explicitly request a new calculation, and explicitly request synthetic registry enrichment for missing supported fields.

The original demonstration companies are:

| SIREN | Company | Entity |
|---|---|---|
| `111111111` | Alpha Logiciels | Horus |
| `222222222` | Beta Conseil | Strong |
| `333333333` | Gamma Data | Horus |
| `444444444` | Delta Info | Horus |
| `555555555` | Epsilon Web | Strong |

The initial CSV data is stored in PostgreSQL. The database, not the frontend, is the source of truth for company ownership, scoring configuration, score history, and registry attempts.

## Scoring model

All five criteria and their weights are stored in PostgreSQL in `scoring_criteria`. The initial configuration is:

| Criterion | Weight | Matching condition |
|---|---:|---|
| Revenue | 30 | €500,000–€2,000,000, inclusive |
| Employees | 20 | 5–30 employees, inclusive |
| NAF code | 25 | Code starts with `62` or `63` |
| Region | 15 | Exact value `Grand Est` |
| Net result | 10 | Strictly greater than zero |
| **Total** | **100** | |

The configuration endpoint allows the five criterion definitions, labels, weights, and thresholds to be updated. Every criterion is mandatory and the weights must total exactly 100. Updates are validated before a transaction locks and updates the existing criterion rows.

### Evaluation statuses

Each criterion receives one of four statuses:

- `MATCHING` — the value is known and satisfies the configured condition.
- `NOT_MATCHING` — the value is known and does not satisfy the condition.
- `UNKNOWN` — no value is available and no failed registry attempt establishes unavailability.
- `UNAVAILABLE` — a supported external lookup was attempted and failed while the relevant field remains empty.

Missing information is not automatically treated as a negative match. Both `UNKNOWN` and `UNAVAILABLE` are excluded from the known-weight denominator.

### Score and completeness

The score is the proportion of known criterion weight that matched:

```text
score = (sum of matching known criterion weights
         / sum of all known criterion weights) × 100
```

Completeness measures how much of the total scoring weight has a known value:

```text
completeness = (sum of known criterion weights / 100) × 100
```

If all criteria are `UNKNOWN` or `UNAVAILABLE`, the score is `null` and completeness is `0`. A real score of `0.00` remains distinct from a company that has never been evaluated. Scores are calculated with decimal-safe handling for financial values and are presented to two decimal places. When companies have equal scores, the dashboard orders the more complete company first; companies without a score appear after evaluated companies.

## Architecture

The solution is a modular monolith with two npm workspaces:

- **Backend:** NestJS REST API, TypeORM persistence, PostgreSQL, DTO validation, authentication guard, scoring, and registry simulation.
- **Frontend:** Next.js App Router application using React and Tailwind CSS. It calls the backend through a Next.js rewrite, so the browser uses one frontend origin during local development.
- **Database:** PostgreSQL. TypeORM migrations define the schema and seed the two demo entities, demo users, and scoring criteria. `synchronize` is disabled.

The frontend rewrite uses `/backend-api/:path*` and forwards to `BACKEND_URL`, defaulting to `http://localhost:3000`. API calls include the `x-demo-user` header. The server still performs all authorization checks.

### Technology choices

| Area | Technology |
|---|---|
| Runtime | Node.js 22 |
| Package management | npm workspaces; one root `package-lock.json` |
| Backend | NestJS 12, TypeScript, REST |
| Persistence | PostgreSQL 19, TypeORM 1.x |
| Validation | `class-validator`, `class-transformer`, Nest `ValidationPipe` |
| API documentation | `@nestjs/swagger`, OpenAPI 3.0 |
| CSV parsing | `csv-parse` |
| Automated tests | Vitest, Supertest, Nest testing utilities |
| Frontend | Next.js 16 App Router, React 19, TypeScript 6 |
| Styling | Tailwind CSS 4 plus semantic global CSS |

Financial database values use PostgreSQL `NUMERIC` columns and are represented as strings in TypeScript to avoid unintended floating-point conversion. The scoring engine uses decimal-safe arithmetic for financial thresholds.

## Project structure

```text
ponclet-project/
├── backend/
│   ├── data/companies.csv
│   ├── src/
│   │   ├── auth/                 # Demo identity guard and request type
│   │   ├── companies/            # Company API, queries and CSV importer
│   │   ├── database/             # TypeORM data source and migrations
│   │   ├── entities/              # TypeORM entities
│   │   ├── registry/              # Synthetic registry and enrichment
│   │   ├── scoring/               # Scoring engine, configuration and runs
│   │   └── scripts/               # Explicit initial import / manual scripts
│   └── test/                      # HTTP end-to-end tests
├── frontend/
│   ├── app/                       # App Router entry point and global CSS
│   ├── components/                # Acquisition dashboard
│   ├── services/                  # Typed backend API client
│   └── types/                     # Frontend API contracts
├── docker-compose.yaml
├── .env.example
├── .gitignore
├── package.json
└── package-lock.json
```

There is one root lockfile. Do not create or commit workspace-specific lockfiles.

## Prerequisites

The project was developed with the following local toolchain:

- Node.js `22.23.3` (use Node `22.22.3` or later in the Node 22 line for the locked Nest tooling engines).
- npm `10.9.9`.
- Docker Engine / Docker Desktop with Docker Compose.
- Git.

The backend listens on port `3000`; the frontend listens on port `3001`. Docker publishes PostgreSQL on host port `5433`, while PostgreSQL itself listens on container port `5432`. `REGISTRY_SIMULATOR_MODE` is optional and defaults to `failure`; use `success` only when demonstrating explicitly labelled synthetic registry values.

## Environment configuration

Create the local environment file from the committed template. The command is shown for both Windows PowerShell and macOS/Linux:

**Windows PowerShell**

```powershell
Copy-Item .env.example .env
```

**macOS / Linux**

```sh
cp .env.example .env
```

Edit `.env` locally and set `DB_PASSWORD` to a password of your choice. Keep the values aligned:

```dotenv
DB_HOST=localhost
DB_PORT=5433
DB_USERNAME=ponclet
DB_PASSWORD=your_local_password
DB_DATABASE=ponclet_db
POSTGRES_PORT=5433
REGISTRY_SIMULATOR_MODE=failure
```

`.env` is excluded by `.gitignore`. Never commit it or paste its password into logs, screenshots, issue reports, or source code. `.env.example` contains placeholders only.

## Run the application

### First-time setup (once per database)

Install the workspaces from the single root lockfile:

```sh
npm ci
```

Start PostgreSQL and wait until it is healthy:

```sh
docker compose up -d db
docker compose ps
```

Build the backend and apply the TypeORM migrations.

**Windows PowerShell**

```powershell
npm run build
Push-Location .\backend
node --env-file=..\.env ..\node_modules\typeorm\cli.js migration:run -d .\dist\database\data-source.js
Pop-Location
```

**macOS / Linux**

```sh
npm run build
(cd backend && node --env-file=../.env ../node_modules/typeorm/cli.js migration:run -d ./dist/database/data-source.js)
```

Migrations create the relational schema, seed the `Horus` and `Strong` entities, create their demo users, insert the five scoring criteria, and install the PostgreSQL trigger that protects score-run history. TypeORM schema synchronization is disabled.

### Import the original CSV once (new, empty databases only)

After migrations, import the original assignment dataset:

```sh
npm run import:companies
```

This imports `backend/data/companies.csv`. It is intentionally explicit and is not idempotent: running it again against a database that already contains those SIRENs returns a duplicate conflict. The supplied demonstration database has already been imported; **do not rerun this command against an existing project database**. Do not edit the original imported values to create test fixtures.

For an additional CSV file, use the authenticated `POST /companies/import` API endpoint described below. It checks that every row belongs to the authenticated demo user's entity.

### Start the application with one command

After the one-time setup above, start PostgreSQL, the NestJS API, and the Next.js frontend together from the repository root:

```sh
npm run dev
```

This cross-platform command starts the Docker Compose PostgreSQL service, waits for its health check, and runs the backend and frontend development servers together. Open:

- Dashboard: http://localhost:3001
- API: http://localhost:3000
- Swagger UI: http://localhost:3000/api/docs

Press `Ctrl+C` to stop the backend and frontend. PostgreSQL is intentionally left running, and its persistent volume is preserved. To stop PostgreSQL without deleting data:

```sh
docker compose stop db
```

**Do not use `docker compose down -v` as a routine stop command**: the `-v` option deletes the database volume.

To run the services separately for debugging, use two terminals from the repository root:

```sh
npm run start:dev
npm run dev:frontend
```

The backend production start script is available in the backend workspace as `start:prod`. For production builds, run:

```sh
npm run build
npm run build:frontend
npm run start:frontend
```

The frontend rewrite uses `BACKEND_URL` when set; otherwise it defaults to `http://localhost:3000`.

## Demo users and authorization

Two seeded demo identities are available:

| Request header | Entity | Accessible companies |
|---|---|---|
| `x-demo-user: horus` | Horus | Alpha Logiciels, Gamma Data, Delta Info |
| `x-demo-user: strong` | Strong | Beta Conseil, Epsilon Web |

The dashboard provides a Horus/Strong selector. Every API request from the frontend includes the selected demo username in `x-demo-user`.

`DemoAuthGuard` normalizes the header, loads the corresponding `DemoUser` and its `BusinessEntity` from PostgreSQL, and attaches it to the request. Company queries are scoped by that authenticated entity on the server. Client-supplied entity identifiers are not trusted. A cross-entity request returns `404` rather than disclosing that another entity's company exists.

**Security limitation:** this is the assignment's fixed-header demonstration authentication mechanism, not production authentication. It does not provide passwords, signed tokens, sessions, MFA, identity federation, or a production-grade threat model. A deployed system should replace it with a proper identity provider and explicit role/permission policies while retaining server-side tenant scoping.

## Provenance and historical calculations

Company fields retain provenance including the source (`csv` or `registry`) and retrieval timestamp. Synthetic registry values also carry a synthetic flag and provider identifier. The importer preserves the original CSV row in `original_data`, including original field strings.

A scoring operation creates a new `score_runs` record. Each record includes the company snapshot, configuration snapshot, criterion results and statuses, provenance, score, completeness, and calculation timestamp. Later configuration changes do not rewrite old runs.

The database migration creates the trigger `trg_score_runs_immutable`, backed by `ponclet_reject_score_run_mutation()`, which rejects `UPDATE` and `DELETE` operations on historical score runs. Do not disable or remove this trigger to clean up tests. Use temporary, unscored company fixtures for tests that require inserts and deletes.

The frontend dashboard retrieves existing score history with `GET` requests only. It does not calculate scores when the page loads. Recalculation is an explicit action because every recalculation permanently adds a new historical record.

## Synthetic registry enrichment

The configured provider is `fictional-registry-simulator`; no real external company registry is called. It has two deterministic modes controlled by `REGISTRY_SIMULATOR_MODE`:

- `success` — returns synthetic employee count (`18`) and/or net result (`125000.00`) for fields requested.
- `failure` — records a synthetic failed attempt and returns no enrichment values. This is the default mode when the setting is absent.

The enrichment service only requests supported fields that are currently empty (`employeeCount` and `netResult`). It locks and reloads the company before applying the response, so existing CSV values are not overwritten. Successful synthetic values receive registry provenance. Successful and failed lookup attempts are persisted in `registry_attempts` with the requesting demo user, requested fields, response/error information, and timestamps.

The scoring service uses the latest relevant registry attempt to distinguish `UNAVAILABLE` from `UNKNOWN` for empty supported fields. Registry failure does not prevent the company from being listed or its other known criteria from being scored. There is no separate public simulator endpoint; enrichment is performed through the company enrichment operation.

## REST API

Swagger UI: [`http://localhost:3000/api/docs`](http://localhost:3000/api/docs)  
OpenAPI JSON: [`http://localhost:3000/api/docs-json`](http://localhost:3000/api/docs-json)

The API uses OpenAPI 3.0. The `x-demo-user` request header is documented as an API-key security scheme. The public root greeting is the only unauthenticated operation; the eight company/scoring operations require a valid demo identity.

| Method | Endpoint | Authentication | Purpose |
|---|---|---|---|
| `GET` | `/` | Public | Root greeting / API availability check |
| `GET` | `/companies` | Required | List companies scoped to the authenticated entity |
| `GET` | `/companies/:companyId` | Required | Retrieve one company within the authenticated entity |
| `POST` | `/companies/:companyId/score-runs` | Required | Calculate and persist a new immutable score run |
| `GET` | `/companies/:companyId/score-runs` | Required | Retrieve the company's history, newest first |
| `POST` | `/companies/:companyId/enrich` | Required | Attempt synthetic enrichment of missing supported fields |
| `POST` | `/companies/import` | Required | Upload and import an entity-scoped CSV file |
| `GET` | `/scoring/configuration` | Required | Retrieve the five active criterion definitions |
| `PUT` | `/scoring/configuration` | Required | Validate and atomically update all five criteria |

### CSV upload contract

`POST /companies/import` accepts `multipart/form-data` with a file field named `file`. The file must have a `.csv` extension, be non-empty, and be no larger than 1 MB. The expected header order is:

```csv
siren,nom,entite,chiffre_affaires,effectif,naf,region,resultat_net
```

SIRENs must contain nine digits. Empty optional values are stored as SQL `NULL`. Duplicate SIRENs return `409`; a row belonging to an entity other than the authenticated user's entity returns `403`. The import is transactional, so a rejected file is not partially inserted. Temporary uploaded files are deleted after processing.

### Scoring configuration contract

`PUT /scoring/configuration` accepts an object containing exactly five criteria. Each criterion has `code`, `label`, `weight`, and `configuration`. All five required criterion codes must appear once, the definitions must be valid for their criterion types, and the weights must add up to 100. Global DTO validation rejects unknown properties and malformed inputs with `400`. Updates run inside a PostgreSQL transaction with pessimistic row locks.

## Frontend dashboard

The dashboard provides:

- Horus/Strong demo-entity switching.
- Company list, search by company name or SIREN, and score sorting with completeness tie-breaking.
- KPI summaries for company count, evaluated companies, average score, and average completeness.
- Company detail information and the four criterion statuses.
- Criterion value, provenance source, timestamp, and synthetic-data label where applicable.
- Historical calculation list and a view of the original CSV data.
- Current scoring configuration display.
- Explicit CSV import, recalculation, and enrichment actions.
- Loading, error, empty, and action-notification states.

The layout uses a compact light interface with white panels, subtle borders, charcoal text, and a restrained violet accent. At smaller viewport widths, the company detail panel moves below the table and the sidebar is hidden. No calculation or registry call is triggered automatically on dashboard load.

## Testing and quality checks

Run these commands from the repository root:

```sh
npm run build
npm run build:frontend
npm run typecheck:frontend
npm test
npm run test:e2e
npm audit
```

Additional available commands:

```sh
npm run lint
npm run test:cov
```

The unit suite covers the scoring engine and registry status derivation. The HTTP end-to-end suite covers entity authorization, company endpoints, registry failure/success flows, scoring configuration validation, CSV upload behavior, Swagger registration, and the PostgreSQL score-run immutability trigger. End-to-end tests require the migrated PostgreSQL database and the original demo entities/users. The E2E Vitest configuration runs test files sequentially because the specs share the same fixture database and some tests use temporary company/registry records.

Tests that need a temporary company clean it up after use and do not create a score run for that fixture. Do not use the historical score calculation scripts as a routine test: they persist immutable score-run records. Never rerun the original CSV import as a test.

A passing build or typecheck does not replace the database-backed E2E tests. Review the final database state separately after E2E execution.

## Known limitations and technical trade-offs

- Demo authentication is a fixed header for the assignment, not a production security mechanism.
- The registry is simulated and its success values are synthetic; no real business-data provider is integrated.
- Registry enrichment is a synchronous request/response operation. Large-scale asynchronous enrichment is not implemented.
- The application is designed around the five-company assignment dataset; list pagination, advanced filtering, and large-dataset performance tuning are future work.
- Scoring configuration can be updated through the API/Swagger interface; the dashboard currently displays configuration but does not expose an editing form.
- The frontend and backend are separate applications in one repository, not independently deployed microservices.
- The API upload limit is 1 MB and uploaded files are processed from a temporary directory rather than retained in object storage.
- Operational concerns such as distributed tracing, production secret management, backups, deployment automation, and alerting are outside this assignment implementation.

The fixed-header identity, synchronous enrichment, and single relational database were chosen to keep the implementation understandable and proportional to the exercise while preserving the critical requirements: server-side entity isolation, score reproducibility, provenance, and immutable history.

## Future improvements

1. Replace the demo header with OIDC/OAuth2 authentication, proper user roles, and tenant-scoped authorization policies.
2. Integrate an actual registry provider behind an interface with quotas, request timeouts, circuit breakers, and provider-specific error handling.
3. Add asynchronous batch enrichment and durable job state for larger datasets.
4. Add pagination, database-backed filtering, query plans/index review, and load tests.
5. Provide an audited scoring-configuration editor with change history and explicit authorization.
6. Add structured logs, health/readiness endpoints, metrics, distributed tracing, automated backups, and CI/CD.
7. Introduce a human-reviewed workflow for AI-proposed business classifications without allowing unapproved predictions into scoring.

## Bonus A — Enriching 50,000 companies

I would not perform 50,000 external lookups inside one HTTP request. The API should validate the batch request, persist a batch record, enqueue jobs, and immediately return a batch identifier with an accepted status. A durable queue (for example, BullMQ backed by Redis, or a managed queue) would decouple the API from the external provider.

A background worker pool would process companies in bounded batches. Worker concurrency and a shared token-bucket or leaky-bucket limiter would enforce the registry's global and per-credential rate limits, including across multiple worker instances. The worker would request only missing fields and would re-check the current company values under a database lock before applying a response. This preserves the existing rule that registry information must never overwrite known CSV or previously enriched data.

Transient timeouts, throttling responses, and provider-side server errors would be retried with exponential backoff and jitter, respecting `Retry-After` when supplied. Permanent validation errors would not be retried. Retries would have a maximum attempt count and a bounded retry window; exhausted jobs would move to a dead-letter queue for inspection and controlled replay. Each job would use an idempotency key based on the batch, company, requested fields, and source/version context to prevent duplicate writes after worker restarts.

The database would retain per-company attempt status, provider reference, requested fields, timestamps, error category, and final outcome. Batch-level counters would expose queued, processing, succeeded, partially succeeded, failed, and retried totals. A progress endpoint or event stream would allow the UI to monitor completion without holding an HTTP connection open. This design keeps API latency bounded, applies provider quotas centrally, and provides an audit trail for every company lookup. **Queues and workers are a proposed design only; they are not implemented in this project.**

## Bonus B — Validating AI-generated classifications

AI classification should create a proposal, not directly mutate the authoritative company classification used by scoring. The proposal would be stored separately with the suggested NAF code/category, explanation, evidence references, model/version, confidence (as supporting metadata, not approval), creation time, and proposal status.

A human reviewer with the appropriate permission would inspect the proposal and supporting evidence, then approve, reject, or request changes. Approval must pass deterministic validation: the code must exist in the allowed taxonomy, its format must be valid, and any assignment-specific constraints must be satisfied. The system would record the reviewer identity, decision, timestamp, previous value, approved value, and rationale in an append-only audit history.

Only an explicitly approved classification would be copied into the authoritative company field used by the scoring engine. Pending, rejected, or merely high-confidence AI proposals would remain separate and would have no effect on the score. The authoritative field's provenance would identify the approved classification source and retain the AI proposal reference plus reviewer approval details. A later correction would create another audited change rather than rewriting the prior decision.

This separates probabilistic suggestions from business decisions: AI can reduce research effort, but deterministic validation and human approval control the value that is allowed to influence acquisition scoring. **AI classification and its approval workflow are a proposed design only; they are not implemented in this project.**
