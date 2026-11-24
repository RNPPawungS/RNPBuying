<?php
use App\Http\Controllers\AuthController;
use App\Http\Controllers\BackupController;
use App\Http\Controllers\DataController;
use App\Http\Controllers\ExportController;
use App\Http\Controllers\FileController;
use App\Http\Controllers\ShipmentController;
use App\Http\Controllers\UserController;
use App\Http\Controllers\WorkspaceController;
use Illuminate\Support\Facades\Route;

Route::get('/login',[AuthController::class,'login'])->name('login');
Route::get('/auth/google',[AuthController::class,'redirect'])->name('auth.google');
Route::get('/auth/google/callback',[AuthController::class,'callback'])->name('auth.google.callback');
Route::post('/logout',[AuthController::class,'logout'])->name('logout');

Route::middleware(['auth','active.user'])->group(function(){
    Route::get('/',[WorkspaceController::class,'index'])->name('workspace');
    Route::get('/api/data',[DataController::class,'show']); Route::put('/api/data',[DataController::class,'update']);
    Route::post('/api/data',[DataController::class,'intake'])->middleware('role:Admin,Sales');
    Route::patch('/api/data',[DataController::class,'archive'])->middleware('role:Admin,Sales');
    Route::patch('/api/users',[UserController::class,'edit'])->middleware('role:Admin');
    Route::get('/api/diagnostics/ls-review',[DataController::class,'diagnostics'])->middleware('role:Admin');
    Route::post('/api/warehouse/{warehouseId}/ship',[ShipmentController::class,'ship']);
    Route::get('/api/users',[UserController::class,'index']); Route::post('/api/users',[UserController::class,'store']); Route::delete('/api/users',[UserController::class,'destroy']);
    Route::post('/api/files',[FileController::class,'store']); Route::get('/api/files',[FileController::class,'download'])->name('files.download');
    Route::get('/api/backups',[BackupController::class,'index']);
    Route::get('/api/export',[ExportController::class,'download'])->middleware('role:Admin');
});
