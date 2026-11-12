<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class UserController extends Controller
{
    const ROLES = ['Admin','Marketing','Executive','Sales','LS','KAM','Head KAM','FA','OPT'];

    public function index(Request $request)
    {
        $user = $request->user();
        $current = $user->only(['email','name','role','status']);
        $current['name'] = $user->workflow_name ?? $user->name;
        $users = $user->role === 'Admin'
            ? User::orderBy('name')->get(['email','name','role','status','created_at','created_by']) : [];
        return response()->json(compact('current','users'))->header('Cache-Control','private, no-store');
    }

    public function store(Request $request) { return $this->saveAccount($request, false); }
    public function edit(Request $request) { return $this->saveAccount($request, true); }

    private function saveAccount(Request $request, bool $editing)
    {
        abort_unless($request->user()->role === 'Admin', 403);
        if ($editing && array_diff(array_keys($request->all()), ['email','name','role'])) {
            return response()->json(['error'=>'Only name and role may be edited.'], 400);
        }
        $values = $request->validate(['email'=>['required','email'], 'name'=>['required','string','max:120','not_regex:/[\x00-\x1F\x7F]/'],
            'role'=>['required', Rule::in(self::ROLES)], 'status'=>['nullable', Rule::in(['Active','Inactive'])]]);
        $email = strtolower($values['email']);
        if (!$editing) {
            $domains = config('services.google.allowed_domains');
            abort_unless(in_array('*',$domains,true) || in_array(substr(strrchr($email,'@'),1),$domains,true), 422, 'This email domain is not permitted.');
        }
        return DB::transaction(function () use ($request, $editing, $email, $values) {
            DB::select('select pg_advisory_xact_lock(72410, 2)');
            $target = User::whereRaw('lower(email) = ?',[$email])->lockForUpdate()->first();
            abort_if($editing && !$target, 404, 'Account not found.');
            $target ??= new User(['email'=>$email, 'created_by'=>$request->user()->email]);
            $status = $editing ? $target->status : ($values['status'] ?? 'Active');
            if ($target->exists && $target->name !== $values['name']) {
                $target->workflow_name ??= $target->name;
            }
            if ($values['role'] !== 'Admin' || $status !== 'Active') $this->protectLastAdmin($target);
            $before = $target->only(['name','role','status']);
            $target->fill(['name'=>$values['name'],'role'=>$values['role'],'status'=>$status])->save();
            $this->audit($request,$target,$editing ? 'Account edited' : 'Account updated',
                json_encode(['before'=>$before,'after'=>$target->only(['name','role','status'])],JSON_THROW_ON_ERROR));
            return ['ok'=>true];
        },3);
    }

    public function destroy(Request $request)
    {
        abort_unless($request->user()->role === 'Admin',403);
        $email = strtolower($request->validate(['email'=>['required','email']])['email']);
        abort_if($email === strtolower($request->user()->email),422,'You cannot delete the account currently in use.');
        return DB::transaction(function () use ($request,$email) {
            DB::select('select pg_advisory_xact_lock(72410, 2)');
            $target = User::whereRaw('lower(email) = ?',[$email])->lockForUpdate()->firstOrFail();
            abort_if($target->created_by === 'System',422,'The system owner account cannot be deleted.');
            $this->protectLastAdmin($target);
            $target->delete();
            $this->audit($request,$target,'Account deleted',$target->name.' · '.$target->role);
            return ['ok'=>true];
        },3);
    }

    private function protectLastAdmin(User $target): void
    {
        if ($target->role === 'Admin' && $target->status === 'Active') {
            abort_if(User::where(['role'=>'Admin','status'=>'Active'])->count() <= 1,409,'The last active Admin must be retained.');
        }
    }

    private function audit(Request $request, User $target, string $action, string $details): void
    {
        DB::table('audit_records')->insert(['ref'=>$target->email,'entity_type'=>'users','action'=>$action,'details'=>$details,
            'actor'=>$request->user()->name,'actor_role'=>$request->user()->role,'created_at'=>now()]);
    }
}
