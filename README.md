# RNP Buying Workspace - Laravel Edition

Self-hosted conversion of the RNP Buying Workspace trial application.

## Target stack

- PHP 8.5
- Laravel 13
- PostgreSQL 17
- Google Workspace OpenID Connect (`@rnpexpress.co.th`)
- Private NAS-backed Laravel filesystem disk
- React 19 frontend preserving the existing workspace UI and workflow

## Installation

1. Provision PostgreSQL and a private NAS mount writable only by the application service account.
2. Copy `.env.example` to `.env` and set database, Google OAuth and storage values.
3. In Google Cloud Console create a Web OAuth client and register the exact callback URL in `GOOGLE_REDIRECT_URI`.
4. Set `BOOTSTRAP_ADMIN_EMAIL` to the first approved company Admin.
5. Run `composer install --no-dev --optimize-autoloader`.
6. Run `npm ci && npm run build`.
7. Run `php artisan key:generate`, then `php artisan migrate --force && php artisan db:seed --force`.
8. Point Nginx document root to this project's `public/` directory.
9. Run `php artisan optimize`; configure PHP-FPM and HTTPS.

## Data migration

The source archive does not contain live Cloudflare D1/R2 data. Export the five D1 tables and all R2 objects before cutover. Import users and the latest `app_state` payload, then copy objects into the configured document disk while preserving file references.

## Shipping reliability

`POST /api/warehouse/{warehouseId}/ship` is an idempotent, transactional action. It locks the state row, updates the warehouse item and quotation fulfilment status, removes the task, writes a backup, and adds an audit event in one PostgreSQL transaction. Repeating a completed request returns success without duplicating side effects.

## Security notes

- Google `hd` must exactly equal `GOOGLE_WORKSPACE_DOMAIN` and the email must be Active in User Management.
- Company-domain membership alone does not grant access.
- Documents are private and are streamed only after server-side role checks.
- Never commit `.env`, database passwords, OAuth secrets or production data.
