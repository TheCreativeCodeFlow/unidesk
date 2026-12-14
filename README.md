# UniDesk Academic Portal (Milestone 1)

Working college portal built with React + TypeScript, Node.js + Express + TypeScript, and PostgreSQL. Serves the frontend and `/api/*` from a single browser origin with server-enforced sessions, CSRF protection, a reusable authorization service, and structured request-correlated permission events for future gateway integration.

## Stack & Architecture

- **Frontend (`frontend/`):** React 19 + TypeScript + Vite using relative `/api/*` calls.
- **Backend (`backend/`):** Express + TypeScript + `pg`, serving both `/api/*` and the built `frontend/dist` under one origin (`http://localhost:3010` by default).
- **Database (`backend/migrations/`):** PostgreSQL 16 with tracked SQL migrations (`schema_migrations`) and idempotent seeding (`seed_state`).
- **Authorization (`backend/src/services/permissionService.ts`):** Single reusable `PermissionService.evaluatePermission()` service evaluated by all protected route handlers against live PostgreSQL state.
- **Structured Events (`backend/src/services/auditLogger.ts`):** Emits JSON lines to `stdout` and `logs/events.ndjson` with server-generated `requestId`, `action`, `decision`, `reasonCode`, `timestamp`, and HMAC-pseudonymized `actorRef` (`acct_...`), excluding passwords, tokens, cookies, and marks.

## Prerequisites (macOS Apple Silicon)

- Node.js `>= 20` and npm
- Docker Desktop (Docker + Docker Compose)

## Fresh Checkout Startup (Docker Compose — Recommended)

1. **Generate local secrets and `.env`** (non-destructive; reads `.env.example` and generates random `SESSION_SECRET`, `CSRF_SECRET`, `LOG_HMAC_SECRET`, `POSTGRES_PASSWORD`, and `SEED_ADMIN_PASSWORD`):

```bash
npm install
npm run setup:env
```

2. **Build and start PostgreSQL + UniDesk Portal on a single origin:**

```bash
docker compose up -d --build
```

The portal container automatically runs database migrations (`migrate.js`), runs the idempotent seed (`seed.js`), and listens at:

- **Portal UI & API origin:** `http://localhost:3010`
- **Health endpoint:** `http://localhost:3010/api/health`

*(Note: Default host ports are `3010` for the portal and `5433` for PostgreSQL so they do not collide with services running on `3000` or `5432`. You can override `PORT` / `POSTGRES_PORT` in `.env`.)*

## Local Node Startup (Optional, with Docker PostgreSQL)

```bash
npm run setup:env
docker compose up -d postgres --wait
npm run migrate
npm run seed
npm run build
npm start
```

For hot-reloading UI development alongside the backend:

```bash
npm run dev
```

*(Vite dev server runs at `http://localhost:5173` and proxies `/api` to `http://localhost:3010`.)*

## Database Seed & Destructive Reset

- **Idempotent seed** (safe to re-run at any time; preserves marks updated during demos and preserves admin assignment grants/revocations):

```bash
npm run seed
```

- **Destructive database reset** (explicitly labelled; drops and recreates the `public` schema, re-applies migrations, and re-seeds initial state):

```bash
npm run db:reset:destructive -- --confirm-destructive
```

## Local-Only Demo Accounts

These credentials are for **local development only** (configured in `.env.example` / `.env`). Change all passwords before any hosted deployment and keep admin credentials private.

| Role | Email | Password Source | Initial State |
| :--- | :--- | :--- | :--- |
| **Student A** | `student.a@unidesk.edu` | `SEED_STUDENT_A_PASSWORD` (`StudentA!Local2026` in `.env.example`) | Marks for `CS401`, `CS402`; assigned to Faculty F |
| **Student B** | `student.b@unidesk.edu` | `SEED_STUDENT_B_PASSWORD` (`StudentB!Local2026` in `.env.example`) | Marks for `CS401`, `CS402`; **not** assigned to Faculty F |
| **Faculty F** | `faculty.f@unidesk.edu` | `SEED_FACULTY_F_PASSWORD` (`FacultyF!Local2026` in `.env.example`) | Assigned to Student A only |
| **Admin** | `admin@unidesk.edu` | Generated `SEED_ADMIN_PASSWORD` inside your local `.env` | Manages faculty-student assignments |

To view your locally generated Admin password:

```bash
grep '^SEED_ADMIN_PASSWORD=' .env
```

## Finding the Backend Event for a Browser Request ID

Whenever an action succeeds or is denied in the browser, the UI displays a server-generated `Request ID` (e.g., `req_62addf75-1529-4f9a-a277-3a5490b0634f`). Look up its exact structured backend event with:

```bash
./scripts/find-event.sh <REQUEST_ID>
```

Or directly via `grep` / Docker logs:

```bash
grep -F '"requestId":"<REQUEST_ID>"' logs/events.ndjson
# or
docker compose logs portal | grep -F "<REQUEST_ID>"
```

## Running Tests & Checks

Make sure PostgreSQL is running (`docker compose up -d postgres --wait`) and `.env` exists (`npm run setup:env`), then run:

```bash
npm run typecheck
npm run build
npm run test:acceptance
```

The acceptance suite (`backend/tests/acceptance.test.ts`) exercises the real Express HTTP server and PostgreSQL database (inside an isolated test schema so your demo data is untouched) across all 10 required scenarios.

## Three-Minute Live Walkthrough

1. **Verify health (`0:15`):** Open `http://localhost:3010/api/health` (or run `curl -s http://localhost:3010/api/health`) and confirm `{"status":"ok","db":"up",...}`.
2. **Faculty update (`0:45`):** Open `http://localhost:3010` and sign in as **Faculty F** (`faculty.f@unidesk.edu` / `Student/Faculty password from .env`). Confirm only **Aarav Nair (Student A)** appears. Update `CS401` to `89.5`, click **Save Mark**, and note the success banner with `Request ID`. Sign out.
3. **Student read & denied cross-student demo (`1:30`):** Sign in as **Student A** (`student.a@unidesk.edu`). Confirm `CS401` displays `89.5 / 100`, refresh the browser page to verify persistence across reloads, then click **Request Student B's Private Marks**. Confirm the **Access Denied** banner displays `STUDENT_CROSS_ACCESS_DENIED`, `None (0 records)`, and a `Server Request ID`.
4. **Trace event by Request ID (`2:00`):** Copy the Request ID from the browser and run `./scripts/find-event.sh <REQUEST_ID>` in your terminal to display the matching `permission_decision` JSON event (`decision: "DENY"`, pseudonymous `actorRef`, zero marks/tokens/passwords).
5. **Admin grant & revoke (`2:45`):** Sign out, sign in as **Admin** (`admin@unidesk.edu` using `SEED_ADMIN_PASSWORD` from `.env`), grant **Faculty F -> Student B**, and observe Faculty F can now view/edit Student B; then click **Revoke** and observe Faculty F's next update is immediately denied.
6. **Idempotent re-seed check (`3:00`):** Run `npm run seed` again and verify Student A's saved `89.5` mark is preserved.

## Additional Documentation

- **Future Gateway Integration:** [docs/GATEWAY_INTEGRATION.md](docs/GATEWAY_INTEGRATION.md)
- **Single-HTTPS-Origin Production Deployment:** [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
