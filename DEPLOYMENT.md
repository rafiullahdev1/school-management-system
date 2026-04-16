# Deployment Checklist

Production deployment guide for the School Management System.
Go through every section before marking a release as production-ready.

---

## 1 · Environment Variables

Copy `.env.example` to `.env.local` (development) or set these in your hosting
platform's secret manager (Vercel, Railway, AWS SSM, etc.).

| Variable                       | Required | Description                                                                 |
| ------------------------------ | -------- | --------------------------------------------------------------------------- |
| `MONGODB_URI`                  | ✅       | Full MongoDB connection string (Atlas recommended for production)           |
| `JWT_ACCESS_SECRET`            | ✅       | 64-char random hex — signs short-lived access tokens (15 min)               |
| `JWT_REFRESH_SECRET`           | ✅       | 64-char random hex — signs long-lived refresh tokens (7 days)               |
| `JWT_RESET_SECRET`             | ✅       | 64-char random hex — signs one-time password-reset tokens (1 hr)            |
| `NEXT_PUBLIC_APP_NAME`         | ✅       | Application name shown in UI                                                |
| `NEXT_PUBLIC_APP_URL`          | ✅       | Full origin URL, e.g. `https://sms.yourschool.com`                          |
| `NODE_ENV`                     | ✅       | Must be `production` in production (enables Secure cookie, etc.)            |
| `RATE_LIMIT_LOGIN_WINDOW_MS`   | —        | Rate-limit window for `/api/auth/login` in ms (default: `900000` = 15 min)  |
| `RATE_LIMIT_LOGIN_MAX`         | —        | Max login attempts per window per IP (default: `10`)                        |
| `RATE_LIMIT_REFRESH_WINDOW_MS` | —        | Rate-limit window for `/api/auth/refresh` in ms (default: `300000` = 5 min) |
| `RATE_LIMIT_REFRESH_MAX`       | —        | Max refresh attempts per window per IP (default: `30`)                      |
| `AUDIT_LOG_TTL_DAYS`           | —        | Days to retain audit log entries (default: `365`)                           |

### Generating secrets

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Run this three times to generate `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `JWT_RESET_SECRET`.
Each secret **must be different**.

---

## 2 · Pre-Deployment Checklist

### Code quality

- [ ] All tests pass: `npm test`
- [ ] No lint errors: `npm run lint`
- [ ] No unused `console.log` statements in production code
- [ ] No hardcoded secrets or credentials anywhere in the codebase
- [ ] `npm run build` completes without errors

### Security

- [ ] All three JWT secrets are unique 64-char random hex values
- [ ] `NODE_ENV=production` is set (enables `Secure` flag on the refresh cookie)
- [ ] `NEXT_PUBLIC_APP_URL` is set to the exact production origin (no trailing slash)
- [ ] HTTP → HTTPS redirect is configured at the reverse proxy / CDN level
- [ ] CORS is restricted to the application origin only (if using a separate API host)
- [ ] Rate limiting is verified to work: `curl -s -o /dev/null -w "%{http_code}" -X POST /api/auth/login` 10 times rapidly should return 429 on the 11th
- [ ] MongoDB connection string uses a **dedicated** application user with least-privilege permissions (read/write to the app DB only — no admin role)
- [ ] MongoDB Atlas network access list is restricted to your server IPs only
- [ ] Audit log collection exists and TTL index is active: `db.auditlogs.getIndexes()`

### Database

- [ ] MongoDB URI points to the production cluster (not localhost or staging)
- [ ] Connection pool is sized appropriately (`?maxPoolSize=10` in the URI for serverless)
- [ ] All required indexes exist (run `npm run build` + inspect startup logs)
- [ ] Database backups are configured and tested (Atlas: enable continuous backup)

### Next.js / Hosting

- [ ] `reactStrictMode: true` in `next.config.js` (already set)
- [ ] Static assets are served from a CDN
- [ ] `next build` output is not cached with stale secrets
- [ ] Health-check endpoint is reachable: `GET /api/health` (add one if missing)

---

## 3 · MongoDB Atlas Production Setup

1. **Cluster tier**: M10+ for production (M0 Free has no backups or dedicated IOPS)
2. **Network Access**: Whitelist only your hosting provider's egress IPs
3. **Database User**: Create a dedicated user with `readWrite` on the app database only
4. **Backup**: Enable **Continuous Backup** (point-in-time recovery)
5. **Alerts**: Set up alerts for high connection count, replication lag, and disk usage
6. **Indexes**: After first deploy, confirm indexes with:
   ```js
   db.auditlogs.getIndexes(); // should include TTL index on createdAt
   db.attendances.getIndexes(); // should include unique {schoolId,classId,sectionId,date}
   db.invoices.getIndexes(); // should include unique invoice number index
   ```

---

## 4 · Vercel Deployment (recommended)

```bash
# Install Vercel CLI
npm i -g vercel

# Set environment variables (run once per variable)
vercel env add MONGODB_URI production
vercel env add JWT_ACCESS_SECRET production
vercel env add JWT_REFRESH_SECRET production
vercel env add JWT_RESET_SECRET production
vercel env add NEXT_PUBLIC_APP_NAME production
vercel env add NEXT_PUBLIC_APP_URL production
vercel env add NODE_ENV production

# Deploy
vercel --prod
```

**Vercel-specific notes:**

- Each API route is a serverless function — the in-memory rate limiter resets on
  cold start. For strict rate limiting across all instances, replace `lib/rateLimit.js`
  with a Redis-backed implementation using `@upstash/redis` + `@upstash/ratelimit`.
- Set `maxDuration` on auth routes in `vercel.json` if needed:
  ```json
  { "functions": { "pages/api/auth/*.js": { "maxDuration": 10 } } }
  ```

---

## 5 · Post-Deployment Smoke Tests

Run these immediately after deploying to production:

```bash
BASE=https://sms.yourschool.com

# 1. Login with valid credentials
curl -c cookies.txt -X POST $BASE/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@school.com","password":"yourpassword"}'
# Expected: 200 + { accessToken, user }

# 2. Refresh token
curl -b cookies.txt -X POST $BASE/api/auth/refresh
# Expected: 200 + { accessToken }

# 3. Rate limit on login (run 11 times quickly)
for i in $(seq 1 11); do
  curl -s -o /dev/null -w "%{http_code}\n" -X POST $BASE/api/auth/login \
    -H 'Content-Type: application/json' \
    -d '{"email":"x","password":"y"}'
done
# Expected: 10x 401, 1x 429

# 4. Admin metrics (replace TOKEN with accessToken from step 1)
curl -H "Authorization: Bearer TOKEN" $BASE/api/admin/metrics
# Expected: 200 + { totalStudents, totalTeachers, attendance, fees, ... }
```

---

## 6 · Security Headers (add to next.config.js)

```js
const securityHeaders = [
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
];

module.exports = {
  reactStrictMode: true,
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }];
  },
};
```

---

## 7 · Monitoring & Alerting

| Tool                            | Purpose                                      |
| ------------------------------- | -------------------------------------------- |
| **MongoDB Atlas Alerts**        | DB CPU, connections, replication lag         |
| **Vercel Analytics**            | Error rate, P95 latency per route            |
| **Sentry** (recommended)        | Runtime exception tracking with stack traces |
| **UptimeRobot / Better Uptime** | External uptime monitoring + on-call alerts  |

To add Sentry:

```bash
npm install @sentry/nextjs
npx @sentry/wizard -i nextjs
```

---

## 8 · Rollback Procedure

1. **Vercel**: `vercel rollback` or click "Rollback" in the dashboard
2. **Database migrations**: All schema changes use additive fields only — no
   rollback needed for MongoDB (schema-less). If you dropped an index, re-add it.
3. **Secrets rotation**: If a JWT secret is rotated, all active sessions are
   invalidated. Users must log in again. Co-ordinate with support.
