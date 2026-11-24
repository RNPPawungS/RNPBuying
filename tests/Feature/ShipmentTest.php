<?php
namespace Tests\Feature;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;
class ShipmentTest extends TestCase {
    use RefreshDatabase;
    public function test_shipment_is_transactional_and_idempotent():void {
        $u=User::create(['email'=>'opt@rnpexpress.co.th','name'=>'OPT Test','role'=>'OPT','status'=>'Active','created_by'=>'Test']);
        $payload=['requests'=>[],'quotes'=>[['id'=>'Q1','fulfilmentStatus'=>'In Warehouse']],'tasks'=>[['id'=>1,'type'=>'warehouse_ship','warehouseId'=>'W1','role'=>'OPT']],'warehouse'=>[['id'=>'W1','quoteId'=>'Q1','status'=>'In Warehouse']],'versions'=>[],'exchangeRates'=>[]];
        DB::table('app_state')->insert(['id'=>1,'payload'=>json_encode($payload),'revision'=>1,'updated_at'=>now(),'updated_by'=>'test']);
        $this->actingAs($u)->postJson('/api/warehouse/W1/ship')->assertOk()->assertJson(['ok'=>true,'revision'=>2]);
        $this->actingAs($u)->postJson('/api/warehouse/W1/ship')->assertOk()->assertJson(['ok'=>true,'alreadyShipped'=>true,'revision'=>2]);
        $this->assertDatabaseHas('audit_records',['ref'=>'W1','action'=>'Status changed']);
        $saved=json_decode(DB::table('app_state')->value('payload'),true);
        $this->assertMatchesRegularExpression('/^\d{4}-\d{2}-\d{2}$/',$saved['warehouse'][0]['shippedAt']);
    }
}
