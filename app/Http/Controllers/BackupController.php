<?php
namespace App\Http\Controllers;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
class BackupController extends Controller {
    public function index(Request $r) { abort_unless($r->user()->role==='Admin',403); if($id=$r->query('id')){$b=DB::table('app_state_backups')->find($id);abort_unless($b,404);return response($b->payload)->header('Content-Type','application/json')->header('Content-Disposition','attachment; filename="RNP_Workspace_Backup_r'.$b->revision.'_'.substr($b->created_at,0,10).'.json"');} return ['backups'=>DB::table('app_state_backups')->select('id','revision','created_at as createdAt','created_by as createdBy')->orderByDesc('id')->limit(100)->get()]; }
}
