# Future Adaptive Cyber Deception Gateway Integration

This document explains how the Milestone 1 UniDesk college portal is structured so a future adaptive cyber deception gateway (Milestone 2+) can forward HTTP requests to the portal and consult its authorization decisions without duplicating college-specific policy inside the gateway.

## 1. Boundary Design

- **Domain Isolation:** All college concepts (`users`, `marks`, `faculty_assignments`, `STUDENT_CROSS_ACCESS_DENIED`, `FACULTY_NOT_ASSIGNED`) live strictly inside the UniDesk backend (`backend/src/services/permissionService.ts` and `backend/src/services/portalService.ts`).
- **Single Reusable Policy Evaluator:** `PermissionService.evaluatePermission()` in `backend/src/services/permissionService.ts` is the single policy decision point used by all protected Express handlers (`/api/marks/*`, `/api/faculty/*`, `/api/admin/*`).
- **No Public Inspection Endpoint in Milestone 1:** Per Milestone 1 security requirements, no public `/api/permissions/*` endpoint is exposed.
- **Relative `/api` Origin Path:** The React SPA calls relative `/api/*` endpoints exclusively (`frontend/src/api/client.ts`), so placing a reverse-proxy gateway in front of the portal requires zero frontend code changes.

## 2. How a Future Trusted Gateway Will Consult `PermissionService`

When the deception gateway is introduced in Milestone 2:

1. **Reverse Proxy Placement:**
   - Browser traffic terminates TLS at the gateway (`https://portal.example.edu`).
   - The gateway forwards portal traffic to the private UniDesk origin (`http://portal:3000`) and sets standard proxy headers (`X-Forwarded-Proto: https`, `X-Forwarded-For`), which Express honors when `TRUST_PROXY=true`.
   - `APP_ORIGIN` is configured to the public gateway origin so `Origin` / CSRF checks succeed seamlessly.

2. **Private Internal Decision Consultation (Recommended Pattern):**
   - Expose an **internal-only** service interface (or private mTLS / VPC-only / Unix-socket route, never routed publicly by the reverse proxy) that wraps `PermissionService.evaluatePermission()`.
   - When the gateway intercepts a sensitive route (e.g., `GET /api/marks/student/:studentId` or `PATCH /api/marks/:markId`), it passes the forwarded session cookie (or verified session reference) to resolve `actor` via `SessionService.validateSession()`, constructs `(actor, action, resource, requestId)`, and calls `PermissionService.evaluatePermission()`.
   - **Important:** The gateway must never trust browser-supplied `role`, `ownerId`, or `userId` headers/fields; `actor` is always derived from the validated session cookie/store.

3. **Request Correlation & Unknown Intent:**
   - Every HTTP response includes `X-Request-Id` and JSON `requestId` (`req_<uuid>`).
   - Every evaluation in `PermissionService` emits one structured NDJSON `permission_decision` event containing:
     - `eventType`: `"permission_decision"`
     - `requestId`: server-generated ID (`req_...`)
     - `timestamp`: ISO 8601 UTC
     - `action`: e.g. `"marks:read"`, `"marks:update"`, `"assignments:grant"`
     - `decision`: `"ALLOW"` | `"DENY"`
     - `reasonCode`: e.g. `"STUDENT_CROSS_ACCESS_DENIED"`, `"FACULTY_NOT_ASSIGNED"`
     - `actorRef`: HMAC-SHA256 pseudonymous account reference (`acct_<16 hex>`) or `"anonymous"`
     - `resourceType`: e.g. `"student_marks"`, `"mark_record"`
   - Denied events record only the factual decision and reason code—leaving the user's intent unknown so the downstream deception/detection engine can decide independently whether a request warrants decoy routing, step-up telemetry, or simple denial.
