<?php
namespace App\Http\Controllers;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
class UserController extends Controller {
    const ROLES=['Admin','Marketing','Executive','Sales','LS','KAM','Head KAM','FA','OPT'];
    public function index(Request $r) { return response()->json(['current'=>$r->user()->only(['email','name','role','status']), 'users'=>$r->user()->role==='Admin'?User::orderBy('name')->get(['email','name','role','status','created_at','created_by']):[]])->header('Cache-Control','private, no-store'); }
    public function store(Request $r) {
        abort_unless($r->user()->role==='Admin',403);
        $v=$r->validate(['email'=>['required','email'],'name'=>['required','string','max:120'],'role'=>['required',Rule::in(self::ROLES)],'status'=>['nullable',Rule::in(['Active','Inactive'])]]);
        $allowed=(array)config('services.google.allowed_domains',[strtolower((string)config('services.google.workspace_domain'))]);
        $emailDomain=substr(strrchr(strtolower($v['email']),'@')?:'',1);
        abort_unless(in_array('*',$allowed,true)||in_array($emailDomain,$allowed,true),422,'This email domain is not permitted. Allowed: '.implode(', ',$allowed));
        User::updateOrCreate(['email'=>strtolower($v['email'])],['name'=>$v['name'],'role'=>$v['role'],'status'=>$v['status']??'Active','created_by'=>$r->user()->email]);
        $this->audit($r,$v['email'],'Account updated',$v['name'].' · '.$v['role'].' · '.($v['status']??'Active'));
        return ['ok'=>true];
    }
    public function destroy(Request $r) {
        abort_unless($r->user()->role==='Admin',403); $v=$r->validate(['email'=>['required','email']]); $email=strtolower($v['email']);
        abort_if($email===strtolower($r->user()->email),422,'You cannot delete the account currently in use.');
        $target=User::whereRaw('lower(email)=?',[strtolower($email)])->firstOrFail();
        if($target->role==='Admin' && $target->status==='Active') abort_if(User::where(['role'=>'Admin','status'=>'Active'])->count()<=1,422,'The last active Admin cannot be deleted.');
        $target->delete(); $this->audit($r,$email,'Account deleted',$target->name.' · '.$target->role); return ['ok'=>true];
    }
    private function audit(Request $r,string $ref,string $action,string $details):void { \DB::table('audit_records')->insert(['ref'=>$ref,'entity_type'=>'users','action'=>$action,'details'=>$details,'actor'=>$r->user()->name,'actor_role'=>$r->user()->role,'created_at'=>now()]); }
}
