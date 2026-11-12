<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
    public function up(): void {
        Schema::create('app_state', function (Blueprint $t) { $t->unsignedSmallInteger('id')->primary(); $t->jsonb('payload'); $t->unsignedBigInteger('revision')->default(1); $t->timestampTz('updated_at'); $t->string('updated_by')->nullable(); });
        Schema::create('app_state_backups', function (Blueprint $t) { $t->id(); $t->jsonb('payload'); $t->unsignedBigInteger('revision'); $t->timestampTz('created_at')->index(); $t->string('created_by'); });
        Schema::create('audit_records', function (Blueprint $t) { $t->id(); $t->string('ref')->index(); $t->string('entity_type',64); $t->string('action',100); $t->text('details'); $t->string('actor'); $t->string('actor_role',32); $t->timestampTz('created_at')->index(); });
        Schema::create('file_records', function (Blueprint $t) { $t->id(); $t->uuid('uuid')->unique(); $t->string('storage_key')->unique(); $t->string('quote_id')->index(); $t->string('kind',64); $t->string('file_name'); $t->string('content_type',150); $t->unsignedBigInteger('size'); $t->timestampTz('uploaded_at'); $t->string('uploaded_by'); });
    }
    public function down(): void { Schema::dropIfExists('file_records'); Schema::dropIfExists('audit_records'); Schema::dropIfExists('app_state_backups'); Schema::dropIfExists('app_state'); }
};
