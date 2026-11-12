# ส่งมอบ RNP Buying Workspace — Laravel v72

[ซอร์ส ZIP ที่ทดสอบ](https://github.com/RNPPawungS/RNPBuying/archive/11c2935a098e14a4e711176175b3a35b880ffda6.zip) · [ดู commit](https://github.com/RNPPawungS/RNPBuying/commit/11c2935a098e14a4e711176175b3a35b880ffda6) · [ดู diff รายไฟล์](https://github.com/RNPPawungS/RNPBuying/compare/389cb5fde4c06214a15fc4e98aab67072fc55e1d...11c2935a098e14a4e711176175b3a35b880ffda6)

เอกสารนี้จัดทำใหม่จากบันทึกการพอร์ตและผลทดสอบของ commit `11c2935a098e14a4e711176175b3a35b880ffda6` เป้าหมายการติดตั้งคือ https://buying.rnpexpress.co.th บนเครื่อง `mkt-pve` ที่ `/var/www/RNP_Buying_Workspace_Laravel` ผลด้านล่างเป็นการทดสอบก่อนส่งมอบ ทีมพัฒนายังต้องตรวจสถานะที่รันจริงบนเซิร์ฟเวอร์

## ความเข้ากันได้และสิ่งที่เปลี่ยน

| หัวข้อ | ผลและสิ่งที่ทีม dev ต้องทราบ |
|---|---|
| ฐานข้อมูล | ⚠️ เพิ่มคอลัมน์ nullable `users.workflow_name` เพื่อคงเจ้าของงานเมื่อผู้ใช้เปลี่ยนชื่อ ไฟล์ migration คือ `database/migrations/2026_11_12_000001_add_workflow_name_to_users.php` ทดสอบอัปเกรด PostgreSQL 17.11 ที่มีข้อมูลจำลองเดิมแล้ว ข้อมูลผู้ใช้ JSONB และ revision ตรงกับก่อนอัปเกรด |
| Routes / API | คงเส้นทางเดิม เพิ่ม POST และ PATCH ที่ `/api/data` สำหรับส่งคำขอและ archive/restore เพิ่ม PATCH ที่ `/api/users` และ GET ที่ `/api/diagnostics/ls-review` สำหรับ Admin การส่งสินค้าใหม่จาก revision เก่าได้รับ HTTP 409 |
| Models / ข้อมูล | ใช้ User, AppState และ FileRecord ของ Laravel เดิม เก็บประวัติและ audit ใน transaction เดียวกับการบันทึก ทดสอบราคาที่บันทึกก่อนเพิ่มฟิลด์ส่วนลด |
| สิทธิ์ | ใช้ Google Socialite, session และ middleware เดิม ทดสอบ OAuth callback ด้วย Google จำลอง การปฏิเสธบัญชี Inactive สิทธิ์ Admin/LS และการมองเห็นงานหลังเปลี่ยนชื่อ Sales |
| เอกสาร | ใช้ UUID ใน file_records และดิสก์ documents เดิม ทดสอบเปิดไฟล์เก่า อัปโหลดเอกสารซัพพลายเออร์ด้วย KAM และจำกัดสิทธิ์ดาวน์โหลด |
| Config | ใช้ .env และ APP_KEY เดิม ไม่มีตัวแปรบังคับใหม่ เก็บ DOCUMENT_STORAGE_ROOT ตามเครื่องจริง ค่าเริ่มต้นคือ storage/app/private/documents |
| Runtime | ⚠️ PHP-FPM ต้องเรียก Node 22 ผ่าน proc_open ได้ npm run build สร้าง bootstrap/workspace/rules.mjs พร้อมไฟล์ node-path ให้ FPM ใช้ตำแหน่ง Node เดียวกับตอน build ใช้ lock file เดิมทั้ง Composer และ npm |

## ผลทดสอบก่อนส่งมอบ

- PHP 8.5.11, Laravel 13.34.0, PostgreSQL 17.11 และ Node 22.23.0 บนเครื่องทดสอบ Windows
- `npm ci`, `npm run build` และ `npm run typecheck` ผ่าน
- `php artisan test` ผ่าน 8 เทสต์ รวม 57 assertions ชุดทดสอบ workflow ผ่าน 54 เทสต์
- `composer install --no-dev --no-interaction --optimize-autoloader`, `php artisan optimize` และการตรวจ API 13 เส้นทางผ่าน
- ขณะส่งมอบรุ่น เครื่องพัฒนาเชื่อมต่อ mkt-pve ไม่ได้ จึงไม่มีผล rnp-check, rnp-deploy หรือ OAuth จริงบน production ในรายงานนี้

## Deploy

1. บันทึก SHA ของรุ่นที่รันจริง และตรวจว่า release ที่จะ deploy ตรงกับ SHA ด้านบน โดยเฉพาะถ้า main มีงานใหม่กว่า
2. รัน `rnp-check` ตรวจ diff, build และ migrate --pretend บน schema เดิม ควรเห็น migration ใหม่เฉพาะ workflow_name ตรวจว่า PHP-FPM pool ของ appuser อ่าน bundle และเรียก Node ได้
3. เมื่อผลตรวจผ่าน รัน `rnp-deploy` ตามขั้นตอนเดิม ไม่มีคำสั่งติดตั้งแพ็กเกจเพิ่มเติม
4. ตรวจ Google login ด้วยบัญชีจริง เปิดเอกสารเดิม และตรวจคำขอที่รอ LS จากบัญชีที่มีสิทธิ์

## Rollback

ถ้า v72 เป็นการเปลี่ยนแปลงเดียวตั้งแต่รุ่นที่รันก่อนหน้า ให้สร้าง branch จาก main ปัจจุบัน แล้วใช้ `git revert 11c2935a098e14a4e711176175b3a35b880ffda6` ตรวจ diff ก่อนรวมและรัน rnp-check ตามด้วย rnp-deploy หากมี commit ภายหลัง ให้ตรวจการพึ่งพาและเทียบกับ SHA ของรุ่นที่เคยรันจริงก่อนย้อน

คงข้อมูลและคอลัมน์ nullable ไว้เมื่อย้อนโค้ด ตรวจสิทธิ์ของ Sales ที่เปลี่ยนชื่อและงานที่บันทึกสถานะใหม่หลัง deploy ก่อนเปิดให้รุ่นเดิมเขียนต่อ

## รายชื่อไฟล์ใน diff ของ GitHub

รายการนี้อ้างอิง diff ระหว่าง Laravel ก่อนพอร์ต (`389cb5f`) กับรุ่นส่งมอบ (`11c2935`) ใช้ลิงก์ diff ด้านบนเพื่อดูรายละเอียดของแต่ละไฟล์

- `.env.example`
- `.gitignore`
- `DATA_MIGRATION.md`
- `DEPLOYMENT_CHECKLIST.md`
- `Dockerfile`
- `README.md`
- `app/Http/Controllers/AuthController.php`
- `app/Http/Controllers/BackupController.php`
- `app/Http/Controllers/Controller.php`
- `app/Http/Controllers/DataController.php`
- `app/Http/Controllers/FileController.php`
- `app/Http/Controllers/ShipmentController.php`
- `app/Http/Controllers/UserController.php`
- `app/Http/Controllers/WorkspaceController.php`
- `app/Http/Middleware/RequireActiveUser.php`
- `app/Http/Middleware/RequireRole.php`
- `app/Models/AppState.php`
- `app/Models/FileRecord.php`
- `app/Models/User.php`
- `app/Providers/AppServiceProvider.php`
- `bootstrap/app.php`
- `bootstrap/cache/.gitignore`
- `bootstrap/providers.php`
- `composer.json`
- `composer.lock`
- `config/app.php`
- `config/auth.php`
- `config/cache.php`
- `config/database.php`
- `config/filesystems.php`
- `config/logging.php`
- `config/queue.php`
- `config/services.php`
- `config/session.php`
- `database/migrations/2026_09_11_000001_create_users_and_sessions.php`
- `database/migrations/2026_09_11_000002_create_workspace_tables.php`
- `database/migrations/2026_09_11_000003_create_cache_tables.php`
- `database/migrations/2026_11_12_000001_add_workflow_name_to_users.php`
- `database/seeders/DatabaseSeeder.php`
- `deploy/nginx.conf`
- `docker-compose.example.yml`
- `package-lock.json`
- `package.json`
- `phpunit.xml`
- `public/favicon.svg`
- `public/index.php`
- `public/og.png`
- `public/rnp-express-official-logo.png`
- `public/rnp-logo-clean.png`
- `resources/css/app.css`
- `resources/js/app.tsx`
- `resources/js/customer-phone.ts`
- `resources/js/dashboard-quote-metrics.ts`
- `resources/js/generated-invoice.ts`
- `resources/js/invoice-currency.ts`
- `resources/js/lost-reasons.ts`
- `resources/js/modules.tsx`
- `resources/js/payment-currency.ts`
- `resources/js/pending-request-drafts.ts`
- `resources/js/quotation-pricing.ts`
- `resources/js/quotation-print.ts`
- `resources/js/request-archive.ts`
- `resources/js/request-intake.ts`
- `resources/js/save-shipment.ts`
- `resources/js/shared-refresh.ts`
- `resources/js/shipment-queue.ts`
- `resources/js/supplier-procurement.ts`
- `resources/js/warehouse-recovery.ts`
- `resources/js/workspace-app.tsx`
- `resources/server/rules.ts`
- `resources/server/run.ts`
- `resources/views/login.blade.php`
- `resources/views/workspace.blade.php`
- `routes/console.php`
- `routes/web.php`
- `scripts/build-workspace-rules.mjs`
- `storage/app/private/documents/.gitkeep`
- `storage/framework/cache/data/.gitignore`
- `storage/framework/sessions/.gitignore`
- `storage/framework/views/.gitignore`
- `storage/logs/.gitignore`
- `tests/Feature/ShipmentTest.php`
- `tests/Feature/WorkspacePortTest.php`
- `tests/TestCase.php`
- `tests/workflows/customer-phone.test.mjs`
- `tests/workflows/dashboard-quote-metrics.test.mjs`
- `tests/workflows/generated-invoice.test.mjs`
- `tests/workflows/invoice-currency.test.mjs`
- `tests/workflows/lost-reasons.test.mjs`
- `tests/workflows/payment-currency.test.mjs`
- `tests/workflows/quotation-pricing.test.mjs`
- `tests/workflows/request-intake.test.mjs`
- `tests/workflows/shipment-queue.test.mjs`
- `tests/workflows/supplier-procurement.test.mjs`
- `tests/workflows/warehouse-recovery.test.mjs`
- `tsconfig.json`
- `vite.config.js`
