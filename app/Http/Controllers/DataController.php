<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Process;

class DataController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        $since = $request->query('since');
        if (is_string($since) && ctype_digit($since) && (string)DB::table('app_state')->where('id', 1)->value('revision') === $since) {
            return response()->json(null, 204)->header('Cache-Control', 'private, no-store');
        }
        return DB::transaction(function () use ($request) {
            $row = DB::table('app_state')->where('id', 1)->sharedLock()->first();
            $result = $this->evaluate($request, $row);
            $data = $result->body->data;
            $data->audit = DB::table('audit_records')->orderByDesc('id')->limit(500)
                ->get(['id','ref','entity_type as entityType','action','details','actor','actor_role as actorRole','created_at as createdAt']);
            return response()->json(['data'=>$data, 'revision'=>(int) ($row->revision ?? 0),
                'empty'=>$row === null, 'updatedAt'=>$row->updated_at ?? null])->header('Cache-Control', 'private, no-store');
        });
    }

    public function intake(Request $request): JsonResponse { return $this->save($request); }
    public function archive(Request $request): JsonResponse { return $this->save($request); }
    public function update(Request $request): JsonResponse { return $this->save($request); }

    private function save(Request $request): JsonResponse
    {
        $expected = $request->header('X-App-Revision');
        if (!$request->isMethod('POST') && (!is_string($expected) || !ctype_digit($expected)
            || ($request->isMethod('PATCH') && (int)$expected < 1))) {
            return response()->json(['error'=>'A valid data revision is required.'], 428);
        }
        return DB::transaction(function () use ($request, $expected) {
            // The row lock also coordinates with the existing shipment endpoint.
            // The transaction-scoped lock serializes the very first insert.
            DB::select('select pg_advisory_xact_lock(72410, 1)');
            $row = DB::table('app_state')->where('id', 1)->lockForUpdate()->first();
            $revision = (int) ($row->revision ?? 0);
            if (!$request->isMethod('POST') && (int)$expected !== $revision) {
                return response()->json(['error'=>'Another user updated the workspace. Refresh before saving.', 'revision'=>$revision], 409);
            }
            $result = $this->evaluate($request, $row);
            if (isset($result->error)) return response()->json(['error'=>$result->error], $result->status);
            if (isset($result->state)) {
                $now = now();
                $email = $request->user()->email;
                if ($row) {
                    DB::table('app_state_backups')->insert(['revision'=>$revision, 'payload'=>$row->payload, 'created_at'=>$now, 'created_by'=>$email]);
                    DB::table('app_state_backups')->whereNotIn('id', DB::table('app_state_backups')->select('id')->orderByDesc('id')->limit(100))->delete();
                }
                DB::table('app_state')->updateOrInsert(['id'=>1], ['payload'=>json_encode($result->state, JSON_THROW_ON_ERROR),
                    'revision'=>++$revision, 'updated_at'=>$now, 'updated_by'=>$email]);
                foreach (array_chunk($result->audit, 250) as $chunk) {
                    DB::table('audit_records')->insert(array_map(fn ($item) => [
                        'ref'=>(string)$item->ref, 'entity_type'=>$item->entityType, 'action'=>$item->action, 'details'=>$item->details,
                        'actor'=>$request->user()->workflow_name ?? $request->user()->name, 'actor_role'=>$request->user()->role, 'created_at'=>$now,
                    ], $chunk));
                }
                $result->body->updatedAt = $now->toIso8601String();
                $result->body->auditCount = count($result->audit);
            }
            $result->body->revision = $revision;
            return response()->json($result->body);
        }, 3);
    }

    private function evaluate(Request $request, ?object $row): object
    {
        $user = $request->user();
        $directory = base_path('bootstrap/workspace');
        $command = [trim(file_get_contents($directory.'/node-path')), $directory.'/rules.mjs'];
        $input = json_encode([
            'method'=>$request->method(), 'previous'=>$row ? json_decode($row->payload, false, 512, JSON_THROW_ON_ERROR) : (object)[],
            'input'=>json_decode($request->getContent()) ?? (object)[], 'at'=>now()->toIso8601String(),
            'account'=>['email'=>$user->email, 'name'=>$user->workflow_name ?? $user->name, 'role'=>$user->role, 'status'=>$user->status],
        ], JSON_THROW_ON_ERROR);
        $result = Process::input($input)->run($command)->throw();
        return json_decode($result->output(), false, 512, JSON_THROW_ON_ERROR);
    }

    public function diagnostics(): JsonResponse
    {
        $row = DB::table('app_state')->where('id', 1)->first();
        $state = json_decode($row->payload ?? '{}', true);
        $ids = ['REQ-261030-001', 'REQ-261029-001'];
        $backups = DB::select("select b.revision, b.created_at, r->>'id' as \"requestId\", r->>'status' as status
            from app_state_backups b cross join lateral jsonb_array_elements(b.payload->'requests') r
            where r->>'id' in (?, ?) order by b.revision desc limit 20", $ids);
        return response()->json([
            'revision'=>$row->revision ?? 0, 'updatedAt'=>$row->updated_at ?? null,
            'requests'=>array_map(fn ($r) => array_intersect_key($r, array_flip(['id','status','deletedAt'])) + ['items'=>count($r['items'] ?? [])], $state['requests'] ?? []),
            'tasks'=>array_map(fn ($t) => array_intersect_key($t, array_flip(['id','role','type','requestId','ref'])), $state['tasks'] ?? []),
            'backups'=>$backups,
            'audit'=>DB::table('audit_records')->whereIn('ref',$ids)->orderByDesc('id')->limit(20)->get(['ref','action','details','actor_role','created_at']),
        ])->header('Cache-Control','private, no-store');
    }
}
