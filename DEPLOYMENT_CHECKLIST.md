# IT Deployment Checklist

- [ ] Ubuntu 24.04 LTS / approved Linux platform
- [ ] Nginx, PHP 8.5-FPM and required Laravel extensions
- [ ] Composer 2 and Node.js 22 LTS
- [ ] PostgreSQL 17 database and least-privilege application account
- [ ] NAS mounted privately and writable only by the application service account
- [ ] Production and UAT environments separated
- [ ] `buying.rnpexpress.com` DNS and HTTPS certificate
- [ ] Google OAuth Web client and exact redirect URI
- [ ] `BOOTSTRAP_ADMIN_EMAIL` approved
- [ ] Database migrations and frontend build completed
- [ ] D1/R2 production export and reconciliation completed
- [ ] All nine roles passed UAT
- [ ] Concurrent save and repeated Mark as Shipped tests passed
- [ ] Database, NAS and configuration backup/restore tested
- [ ] Monitoring for availability, 5xx, database, storage and backup failures
