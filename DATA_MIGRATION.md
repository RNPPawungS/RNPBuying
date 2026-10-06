# Production Data Migration

The application archive contains no live business records or uploaded documents.

## Required exports from the current platform

1. D1 tables: `app_state`, `app_state_backups`, `users`, `audit_records`, `file_records`.
2. Every R2 object, preserving object key, content type, original filename and metadata.
3. Counts for every table and file kind plus SHA-256 checksums.
4. The final `app_state.revision` and cutover timestamp.

## Import order

1. Put the old system into maintenance/read-only mode.
2. Run Laravel migrations and create the bootstrap Admin.
3. Import users, mapping email/name/role/status. Leave `google_subject` null until first Google login.
4. Import the latest app payload into `app_state` with its revision.
5. Copy each R2 object to the private document disk.
6. Create new `file_records` UUID values and replace legacy R2 keys inside the app payload with those UUIDs.
7. Import audit history and selected backups.
8. Reconcile request, quotation, task, warehouse, user, audit and file counts.
9. Test sample Invoice/Slip/Image downloads for every permitted role.
10. Run end-to-end and concurrent shipment UAT before changing DNS.

Never import production credentials, session cookies or OAuth secrets from the old platform.
