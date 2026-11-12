<?php
namespace App\Http\Controllers;
use App\Models\FileRecord;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class FileController extends Controller {
    const KINDS=['invoice','payment-slip','product-image','fa-transfer-slip','supplier-payment-slip','supplier-document'];
    public function store(Request $r) {
        $r->validate(['file'=>'required|file','quoteId'=>'required|string|max:100','kind'=>'required|in:'.implode(',',self::KINDS)]); $kind=$r->string('kind')->toString(); $file=$r->file('file'); $role=$r->user()->role;
        $allowed=['supplier-document'=>['Admin','KAM'],'product-image'=>['Admin','Sales'],'fa-transfer-slip'=>['Admin','FA'],'supplier-payment-slip'=>['Admin','KAM'],'invoice'=>['Admin','FA'],'payment-slip'=>['Admin','KAM']];
        abort_unless(in_array($role,$allowed[$kind],true),403); $max=(int)config($kind==='product-image'?'filesystems.product_image_mb':'filesystems.document_mb')*1024*1024;
        if($file->getSize()>$max)throw ValidationException::withMessages(['file'=>'File exceeds the permitted size.']); if($kind==='product-image'&&!str_starts_with((string)$file->getMimeType(),'image/'))throw ValidationException::withMessages(['file'=>'Please select an image file.']);
        abort_if(preg_match('/\.(html?|svg|m?js|exe|dll|bat|cmd|ps1|sh|com|msi|jar)$/i',$file->getClientOriginalName()),422,'This file type is not permitted.');
        if ($kind === 'supplier-document') {
            $state = \App\Models\AppState::find(1);
            abort_unless(collect($state?->payload['quotes'] ?? [])->contains('id', $r->input('quoteId')), 404, 'Quotation not found.');
        }
        $uuid=(string)Str::uuid();$name=preg_replace('/[^a-zA-Z0-9._-]+/','-',basename($file->getClientOriginalName()));$key=$kind.'/'.rawurlencode($r->string('quoteId')->toString()).'/'.$uuid.'-'.$name; Storage::disk('documents')->putFileAs(dirname($key),$file,basename($key));
        FileRecord::create(['uuid'=>$uuid,'storage_key'=>$key,'quote_id'=>$r->string('quoteId'),'kind'=>$kind,'file_name'=>$file->getClientOriginalName(),'content_type'=>$file->getMimeType()?:'application/octet-stream','size'=>$file->getSize(),'uploaded_at'=>now(),'uploaded_by'=>$r->user()->email]);
        return ['key'=>$uuid,'fileName'=>$file->getClientOriginalName(),'url'=>route('files.download',['key'=>$uuid]),'uploadedAt'=>now()->toIso8601String()];
    }
    public function download(Request $r) {
        $record=FileRecord::where('uuid',$r->query('key'))->firstOrFail(); $docs=['Admin','FA','KAM'];$images=['Admin','Sales','LS','KAM','Head KAM']; abort_unless(in_array($r->user()->role,$record->kind==='product-image'?$images:$docs,true),403);
        abort_unless(Storage::disk('documents')->exists($record->storage_key),404); return Storage::disk('documents')->download($record->storage_key,$record->file_name,['Content-Type'=>$record->content_type,'Cache-Control'=>'private, no-store','X-Content-Type-Options'=>'nosniff']);
    }
}
