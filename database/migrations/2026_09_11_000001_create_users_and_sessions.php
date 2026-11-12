<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
    public function up(): void {
        Schema::create('users', function (Blueprint $t) {
            $t->id(); $t->string('google_subject')->nullable()->unique(); $t->string('email')->unique(); $t->string('name');
            $t->string('role',32); $t->string('status',16)->default('Active'); $t->timestampTz('last_login_at')->nullable();
            $t->string('created_by')->default('System'); $t->rememberToken(); $t->timestampsTz();
            $t->index(['role','status']);
        });
        Schema::create('sessions', function (Blueprint $t) {
            $t->string('id')->primary(); $t->foreignId('user_id')->nullable()->index(); $t->string('ip_address',45)->nullable();
            $t->text('user_agent')->nullable(); $t->text('payload'); $t->integer('last_activity')->index();
        });
    }
    public function down(): void { Schema::dropIfExists('sessions'); Schema::dropIfExists('users'); }
};
