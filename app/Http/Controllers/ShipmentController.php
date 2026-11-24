<?php
namespace App\Http\Controllers;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ShipmentController extends Controller {
    public function ship(Request $r,string $warehouseId) {
        abort_unless(in_array($r->user()->role,['Admin','OPT'],true),403);
        return DB::transaction(function()use($r,$warehouseId){
            $row=DB::table('app_state')->where('id',1)->lockForUpdate()->firstOrFail(); $data=json_decode($row->payload,true); $found=false;$quoteId=null;
            foreach($data['warehouse'] as &$item)if((string)($item['id']??'')===$warehouseId){$found=true;$quoteId=$item['quoteId']??null;if(($item['status']??'')==='Shipped')return ['ok'=>true,'alreadyShipped'=>true,'revision'=>(int)$row->revision,'data'=>$this->shipmentView($data, $r->user()->role)];if ($r->hasHeader('X-App-Revision') && (string)$row->revision !== $r->header('X-App-Revision')) return response()->json(['error'=>'Another user updated the workspace. Refresh before shipping.','revision'=>(int)$row->revision],409);abort_unless(($item['status']??'')==='In Warehouse',422,'Accept the goods before marking them as shipped.');$item['status']='Shipped';$item['shippedAt']=$item['shippedAt']??now('Asia/Bangkok')->toDateString();}
            abort_unless($found,404,'Warehouse item not found.');
            $related=array_values(array_filter($data['warehouse'],fn($x)=>($x['quoteId']??null)===$quoteId));$all=count($related)>0&&count(array_filter($related,fn($x)=>($x['status']??'')==='Shipped'))===count($related);
            foreach($data['quotes'] as &$q)if(($q['id']??null)===$quoteId)$q['fulfilmentStatus']=$all?'Shipped':'Partially Shipped';
            $data['tasks']=array_values(array_filter($data['tasks'],fn($t)=>!(($t['type']??'')==='warehouse_ship'&&($t['warehouseId']??'')===$warehouseId)));
            DB::table('app_state_backups')->insert(['payload'=>$row->payload,'revision'=>$row->revision,'created_at'=>now(),'created_by'=>$r->user()->email]);
            $next=(int)$row->revision+1; DB::table('app_state')->where('id',1)->update(['payload'=>json_encode($data),'revision'=>$next,'updated_at'=>now(),'updated_by'=>$r->user()->email]);
            DB::table('audit_records')->insert(['ref'=>$warehouseId,'entity_type'=>'warehouse','action'=>'Status changed','details'=>'In Warehouse → Shipped','actor'=>$r->user()->name,'actor_role'=>$r->user()->role,'created_at'=>now()]);
            return ['ok'=>true,'revision'=>$next,'data'=>$this->shipmentView($data, $r->user()->role)];
        },3);
    }

    private function shipmentView(array $data, string $role): array
    {
        if ($role === 'Admin') return $data;
        return [
            'warehouse'=>$data['warehouse'] ?? [], 'quotes'=>$data['quotes'] ?? [],
            'tasks'=>array_values(array_filter($data['tasks'] ?? [], fn ($task) => ($task['role'] ?? null) === 'OPT')),
            'requests'=>[], 'versions'=>[], 'exchangeRates'=>[], 'audit'=>[],
            'reservedRequestIds'=>array_column($data['requests'] ?? [], 'id'),
        ];
    }
}
