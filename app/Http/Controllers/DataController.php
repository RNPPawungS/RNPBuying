<?php
namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;

class DataController extends Controller
{
    const COLLECTIONS=['requests','quotes','tasks','warehouse','versions','exchangeRates'];
    private function empty():array { return ['requests'=>[],'quotes'=>[],'tasks'=>[],'warehouse'=>[],'versions'=>[],'exchangeRates'=>[],'audit'=>[]]; }
    private function clean($value):array { $source=is_array($value)?$value:[]; $out=[]; foreach(self::COLLECTIONS as $k)$out[$k]=isset($source[$k])&&is_array($source[$k])?$source[$k]:[]; return $out; }
    public function show(Request $r) {
        $row=DB::table('app_state')->where('id',1)->first();
        if(!$row)return response()->json(['data'=>$this->empty(),'revision'=>0,'empty'=>true])->header('Cache-Control','private, no-store');
        $payload=$this->visible($this->clean(json_decode($row->payload,true)), $r->user());
        $payload['audit']=DB::table('audit_records')->orderByDesc('id')->limit(500)->get()->map(fn($x)=>['id'=>$x->id,'ref'=>$x->ref,'entityType'=>$x->entity_type,'action'=>$x->action,'details'=>$x->details,'actor'=>$x->actor,'actorRole'=>$x->actor_role,'createdAt'=>$x->created_at])->all();
        return response()->json(['data'=>$payload,'revision'=>(int)$row->revision,'updatedAt'=>$row->updated_at,'empty'=>false])->header('Cache-Control','private, no-store');
    }
    public function update(Request $r) {
        $incoming=$this->clean($r->json()->all()); foreach(self::COLLECTIONS as $k)if(!is_array($r->json($k)))return response()->json(['error'=>'Invalid application data'],422);
        $expected=(int)$r->header('X-App-Revision',-1); if($expected<0)return response()->json(['error'=>'A valid data revision is required.'],428);
        return DB::transaction(function()use($r,$incoming,$expected){
            $row=DB::table('app_state')->where('id',1)->lockForUpdate()->first(); $current=$row?(int)$row->revision:0;
            if($expected!==$current)return response()->json(['error'=>'Another user updated the workspace. Refresh before making more changes.','revision'=>$current],409);
            $before=$row?$this->clean(json_decode($row->payload,true)):$this->clean([]); $after=$this->mergeForRole($before,$incoming,$r->user()); $next=$current+1;
            if($row){DB::table('app_state_backups')->insert(['payload'=>json_encode($before),'revision'=>$current,'created_at'=>now(),'created_by'=>$r->user()->email]); DB::table('app_state_backups')->whereNotIn('id',DB::table('app_state_backups')->orderByDesc('id')->limit(100)->pluck('id'))->delete(); DB::table('app_state')->where('id',1)->update(['payload'=>json_encode($after),'revision'=>$next,'updated_at'=>now(),'updated_by'=>$r->user()->email]);}
            else DB::table('app_state')->insert(['id'=>1,'payload'=>json_encode($after),'revision'=>1,'updated_at'=>now(),'updated_by'=>$r->user()->email]);
            $this->recordChanges($before,$after,$r); return ['ok'=>true,'revision'=>$next,'updatedAt'=>now()->toIso8601String()];
        },3);
    }
    private function visible(array $p,$u):array {
        if(in_array($u->role,['Admin','Marketing','Executive','KAM'],true))return $p;
        $e=$this->clean([]); $e['tasks']=array_values(array_filter($p['tasks'],fn($x)=>($x['role']??'')===$u->role));
        if($u->role==='Sales')$e['requests']=array_values(array_filter($p['requests'],fn($x)=>($x['sales']??'')===$u->name));
        elseif($u->role==='LS')$e['requests']=$p['requests']; elseif($u->role==='Head KAM'){$e['requests']=$p['requests'];$e['quotes']=$p['quotes'];}
        elseif($u->role==='FA')$e['quotes']=$p['quotes']; elseif($u->role==='OPT'){$e['warehouse']=$p['warehouse'];$e['quotes']=$p['quotes'];} return $e;
    }
    private function mergeForRole(array $old,array $new,$u):array {
        if($u->role==='Admin')return $new; if(in_array($u->role,['Marketing','Executive'],true))return $old;
        if($u->role==='KAM'){foreach(['quotes','tasks','warehouse']as$k)$old[$k]=$new[$k];return $old;}
        if($u->role==='Sales'){$own=array_filter($new['requests'],fn($x)=>($x['sales']??'')===$u->name);$old['requests']=array_values(array_merge(array_filter($old['requests'],fn($x)=>($x['sales']??'')!==$u->name),$own));}
        elseif($u->role==='LS')$old['requests']=$new['requests']; elseif(in_array($u->role,['Head KAM','FA'],true))$old['quotes']=$new['quotes']; elseif($u->role==='OPT'){$old['warehouse']=$new['warehouse'];$old['quotes']=$new['quotes'];}
        $old['tasks']=$new['tasks']; return $old;
    }
    private function recordChanges(array $a,array $b,Request $r):void { foreach(self::COLLECTIONS as$k)if(json_encode($a[$k])!==json_encode($b[$k]))DB::table('audit_records')->insert(['ref'=>$k,'entity_type'=>$k,'action'=>'Updated','details'=>'Collection updated','actor'=>$r->user()->name,'actor_role'=>$r->user()->role,'created_at'=>now()]); }
}
