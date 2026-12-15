# Single-HTTPS-Origin Production Deployment Guide

This guide covers deploying UniDesk on a single HTTPS origin with a private PostgreSQL database.

## 1. Architecture Overview

- **Public TLS Reverse Proxy** (Caddy, Nginx, AWS ALB, or Cloudflare Tunnel) terminates HTTPS on `https://your-domain.example`.
- **UniDesk Portal Container** (`Dockerfile`) serves both the static React bundle and `/api/*` under that single origin on internal port `3000`.
- **PostgreSQL 16** runs on a private Docker network or private VPC subnet with **no public port exposed**.

## 2. Required Environment Variables

Create production secrets securely in your host secret manager (never commit `.env` or secret values to git):

```bash
NODE_ENV=production
PORT=3000
APP_ORIGIN=https://portal.yourdomain.edu
COOKIE_SECURE=true
TRUST_PROXY=true

# Private PostgreSQL connection (never expose 5432 publicly)
DATABASE_URL=postgresql://unidesk_app:<STRONG_DB_PASSWORD>@<PRIVATE_PG_HOST>:5432/unidesk

# Generate each with: openssl rand -hex 32
SESSION_SECRET=<64_HEX_CHARS>
CSRF_SECRET=<64_HEX_CHARS>
LOG_HMAC_SECRET=<64_HEX_CHARS>

SESSION_TTL_HOURS=12
EVENT_LOG_FILE=/app/logs/events.ndjson

# Override ALL seeded demo passwords in hosted environments.
# Keep SEED_ADMIN_PASSWORD strictly private in your secret manager.
SEED_ADMIN_PASSWORD=<STRONG_PRIVATE_ADMIN_PASSWORD>
SEED_FACULTY_F_PASSWORD=<STRONG_FACULTY_PASSWORD>
SEED_STUDENT_A_PASSWORD=<STRONG_STUDENT_A_PASSWORD>
SEED_STUDENT_B_PASSWORD=<STRONG_STUDENT_B_PASSWORD>
```

## 3. Example Caddy Reverse Proxy (`Caddyfile`)

```caddyfile
portal.yourdomain.edu {
    reverse_proxy portal:3000
}
```

Caddy automatically obtains and renews Let's Encrypt TLS certificates and forwards `X-Forwarded-Proto: https` so Express sets `Secure`, `HttpOnly`, `SameSite=Lax` session cookies when `COOKIE_SECURE=true` and `TRUST_PROXY=true`.

## 4. Production Compose Override Checklist

1. Remove host port bindings on `postgres` (`ports:` must not publish `5432` to the host or `0.0.0.0`).
2. Bind `portal` only to loopback (`127.0.0.1:3010:3000`) if Nginx/Caddy runs on the host, or keep it internal-only on the reverse-proxy Docker network.
3. Run migrations and idempotent seeding on deploy (handled automatically by the container entrypoint, or explicitly via `node backend/dist/db/migrate.js && node backend/dist/db/seed.js`).
4. Verify `/api/health` returns `{"status":"ok","db":"up",...}` over `https://portal.yourdomain.edu/api/health`.
5. Rotate `SEED_ADMIN_PASSWORD` and keep admin credentials out of documentation, frontend code, and public screenshots.

## 5. Split Hosting: Vercel (Frontend) + Render (Backend & Private PostgreSQL)

Because UniDesk uses relative `/api/*` requests with host-only `HttpOnly; SameSite=Lax; Secure` session cookies and server-enforced `Origin` validation, Vercel must proxy `/api/*` to Render on the same Vercel origin (configured in `vercel.json`):

1. **Deploy Render first (`render.yaml`):**
   - Create a Blueprint from this repository in Render (`unidesk-db` + `unidesk-portal`).
   - Enter private passwords for `SEED_ADMIN_PASSWORD`, `SEED_FACULTY_F_PASSWORD`, `SEED_STUDENT_A_PASSWORD`, and `SEED_STUDENT_B_PASSWORD` in Render's secret prompts.
   - Set `APP_ORIGIN` temporarily to your Render URL, then update it once Vercel provides your `.vercel.app` URL (or set comma-separated `https://<your-vercel-app>.vercel.app,https://<your-render-service>.onrender.com`).
   - If Render PostgreSQL requires TLS with a self-signed certificate on your plan, set `DATABASE_SSL=no-verify`.
2. **Update `vercel.json` and deploy Vercel:**
   - Replace `REPLACE_WITH_YOUR_RENDER_SERVICE.onrender.com` in `vercel.json` with your actual Render web service hostname, commit, and push.
   - Import the repository in Vercel with Root Directory set to `.` (build settings and `/api/*` rewrites are picked up from `vercel.json`).
3. **Sync `APP_ORIGIN` on Render:**
   - Ensure `APP_ORIGIN` on Render includes `https://<your-vercel-app>.vercel.app` (exact origin, no trailing slash) and redeploy/restart the Render service if changed.
