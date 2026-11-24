<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use ZipArchive;

// Laravel port of the Sites v78 Admin data export (app/api/export/archive.mjs).
// Builds a ZIP with the business tables, uploaded documents and a manifest.
class ExportController extends Controller
{
    // Business tables only. Framework tables (sessions, cache, migrations) hold
    // session cookies and internals, so they are never exported.
    private const TABLES = ['app_state', 'app_state_backups', 'audit_records', 'file_records', 'users'];
    private const CREDENTIAL = '/(?:password|passwd|secret|credential|(?:oauth|access|refresh|session|bearer|auth|api|remember)[_-]?(?:token|key|cookie)|private[_-]?key|authorization|^token$|^cookies?$|^sessions?$)/i';

    public function download(Request $request)
    {
        $part = $request->query('part', 'all');
        $limitRaw = (string) $request->query('limit', '200');
        $cursor = (string) $request->query('cursor', '');
        if (!in_array($part, ['all', 'db', 'files'], true)
            || ($part !== 'files' && ($request->has('cursor') || $request->has('limit')))
            || !preg_match('/^[1-9]\d*$/', $limitRaw) || (int) $limitRaw > 1000
            || ($cursor !== '' && !ctype_digit($cursor))) {
            return response()->json(['error' => 'Invalid export part, cursor or limit.'], 400)->header('Cache-Control', 'private, no-store');
        }
        $limit = (int) $limitRaw;
        $offset = (int) ($cursor ?: 0);

        $now = now();
        $user = $request->user();
        $tmp = tempnam(sys_get_temp_dir(), 'rnp-export-');
        $zip = new ZipArchive();
        if ($zip->open($tmp, ZipArchive::OVERWRITE) !== true) throw new RuntimeException('Could not create export archive.');

        try {
            $manifest = DB::transaction(function () use ($zip, $part, $limit, $offset, $now, $user) {
                // FOR SHARE on the workspace row blocks saves (which lock it FOR UPDATE)
                // until the export is read, so every table reflects one revision.
                $state = DB::table('app_state')->where('id', 1)->sharedLock()->first();
                $payload = json_decode($state->payload ?? '{}', true) ?: [];
                $manifest = [
                    'format' => 'rnp-laravel-export/1', 'exportedAt' => $now->toIso8601String(), 'exportedBy' => $user->email,
                    'appStateRevision' => (int) ($state->revision ?? 0), 'appStateUpdatedAt' => (string) ($state->updated_at ?? ''),
                    'tables' => [], 'excludedColumns' => [], 'collections' => [],
                    'files' => ['total' => 0, 'totalBytes' => 0, 'byKind' => (object) []], 'missingObjects' => [],
                    'part' => $part, 'nextCursor' => null,
                ];
                foreach ($payload as $key => $value) if (is_array($value) && array_is_list($value)) $manifest['collections'][$key] = count($value);

                foreach (self::TABLES as $table) {
                    if (!Schema::hasTable($table)) { if ($part !== 'files') $zip->addFromString("db/$table.json", '[]'); continue; }
                    $columns = Schema::getColumnListing($table);
                    $excluded = array_values(array_filter($columns, fn ($c) => preg_match(self::CREDENTIAL, $c)));
                    if ($excluded) $manifest['excludedColumns'][$table] = $excluded;
                    $manifest['tables'][$table] = DB::table($table)->count();
                    if ($part === 'files') continue;
                    $keep = array_values(array_diff($columns, $excluded));
                    $order = in_array('id', $columns, true) ? 'id' : $keep[0];
                    $rows = DB::table($table)->select($keep)->orderBy($order)->get()->map(function ($row) use ($table) {
                        $row = (array) $row;
                        if ($table === 'app_state' && isset($row['payload'])) $row['payload_parsed'] = json_decode($row['payload'], true);
                        return $row;
                    });
                    $zip->addFromString("db/$table.json", json_encode($rows, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
                }
                if ($part !== 'files') {
                    $zip->addFromString('db/_tables.json', json_encode(array_map(fn ($name, $n) => ['name' => $name, 'rowCount' => $n],
                        array_keys($manifest['tables']), $manifest['tables']), JSON_THROW_ON_ERROR));
                }

                if ($part !== 'db' && Schema::hasTable('file_records')) {
                    $query = DB::table('file_records')->orderBy('id');
                    if ($part === 'files') $query->offset($offset)->limit($limit + 1);
                    $records = $query->get();
                    if ($part === 'files' && $records->count() > $limit) {
                        $records = $records->slice(0, $limit);
                        $manifest['nextCursor'] = (string) ($offset + $limit);
                    }
                    $disk = Storage::disk('documents');
                    $index = [];
                    $byKind = [];
                    foreach ($records as $record) {
                        $key = $record->storage_key;
                        if (!$key || str_contains($key, '\\') || preg_match('#(^|/)\.\.?(/|$)#', $key) || !$disk->exists($key)) {
                            $manifest['missingObjects'][] = $key;
                            continue;
                        }
                        $path = $disk->path($key);
                        $zip->addFile($path, 'files/'.$key);
                        $size = filesize($path);
                        $index[] = ['key' => $key, 'uuid' => $record->uuid, 'quoteId' => $record->quote_id, 'kind' => $record->kind,
                            'fileName' => $record->file_name, 'contentType' => $record->content_type, 'size' => $size,
                            'sha256' => hash_file('sha256', $path), 'zipPath' => 'files/'.$key];
                        $manifest['files']['total']++;
                        $manifest['files']['totalBytes'] += $size;
                        $byKind[$record->kind] = ($byKind[$record->kind] ?? 0) + 1;
                    }
                    $manifest['files']['byKind'] = (object) $byKind;
                    $zip->addFromString('files/objects.json', json_encode($index, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
                }
                sort($manifest['missingObjects']);
                $zip->addFromString('manifest.json', json_encode($manifest, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
                return $manifest;
            });
            if (!$zip->close()) throw new RuntimeException('Could not finish export archive.');
        } catch (\Throwable $error) {
            @$zip->close();
            @unlink($tmp);
            report($error);
            return response()->json(['error' => 'Export failed. Retry or choose a smaller part.'], 500)->header('Cache-Control', 'private, no-store');
        }

        DB::table('audit_records')->insert(['ref' => 'export', 'entity_type' => 'system', 'action' => 'Data exported',
            'details' => $part.' rev '.$manifest['appStateRevision'].', '.$manifest['files']['total'].' files',
            'actor' => $user->workflow_name ?? $user->name, 'actor_role' => $user->role, 'created_at' => now()]);

        $headers = ['Content-Type' => 'application/zip', 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff'];
        if ($manifest['nextCursor']) $headers['X-Export-Next-Cursor'] = $manifest['nextCursor'];
        return response()->download($tmp, 'rnp-export-'.$now->format('Ymd-His').'.zip', $headers)->deleteFileAfterSend();
    }
}
