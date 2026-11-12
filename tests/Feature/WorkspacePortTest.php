<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class WorkspacePortTest extends TestCase
{
    use RefreshDatabase;

    private function user(string $role): User
    {
        return User::create(['name'=>$role, 'email'=>strtolower($role).'@rnpexpress.co.th',
            'role'=>$role, 'status'=>'Active', 'created_by'=>'Test']);
    }

    private function intake(): array
    {
        return ['request'=>['id'=>'REQ-261112-001','customer'=>'Example','destination'=>'Bangkok',
            'status'=>'Pending LS Review','items'=>[['id'=>'item-1','name'=>'Box','quantity'=>1]]]];
    }

    public function test_intake_is_idempotent_after_postgres_reorders_json_and_ls_can_see_the_task(): void
    {
        $sales = $this->user('Sales');
        $ls = $this->user('LS');
        $this->actingAs($sales)->postJson('/api/data',$this->intake())->assertOk()
            ->assertJsonPath('revision',1)->assertJsonPath('lsTask.ref','REQ-261112-001');
        $this->postJson('/api/data',$this->intake())->assertOk()->assertJsonPath('revision',1);
        $this->actingAs($ls)->getJson('/api/data')->assertOk()->assertJsonCount(1,'data.tasks')
            ->assertJsonPath('data.tasks.0.role','LS');
        $this->postJson('/api/data',$this->intake())->assertForbidden();
        $this->getJson('/api/diagnostics/ls-review')->assertForbidden();
    }

    public function test_archive_checks_revision_and_keeps_history_and_ownership_after_a_rename(): void
    {
        $sales = $this->user('Sales');
        $admin = $this->user('Admin');
        $this->actingAs($sales)->postJson('/api/data',$this->intake())->assertOk();
        $this->actingAs($admin)->patchJson('/api/users',['email'=>$sales->email,'name'=>'New Name','role'=>'Sales'])->assertOk();
        $data = ['requestId'=>'REQ-261112-001','action'=>'archive'];
        $this->actingAs($sales->fresh())->getJson('/api/data')->assertJsonPath('data.requests.0.sales','Sales');
        $this->patchJson('/api/data',$data,['X-App-Revision'=>'99'])->assertConflict();
        $this->patchJson('/api/data',$data,['X-App-Revision'=>'1'])->assertOk()->assertJsonPath('revision',2);
        $this->getJson('/api/data')->assertJsonCount(0,'data.requests');
        $this->actingAs($admin)->patchJson('/api/data',array_merge($data,['action'=>'restore']),['X-App-Revision'=>'2'])
            ->assertOk()->assertJsonPath('revision',3);
        $this->getJson('/api/diagnostics/ls-review')->assertOk();
        $this->assertDatabaseCount('app_state_backups',2);
    }

    public function test_legacy_snapshots_keep_other_roles_tasks_and_old_pricing(): void
    {
        $admin = $this->user('Admin');
        $ls = $this->user('LS');
        $snapshot=['requests'=>[], 'tasks'=>[['id'=>1,'role'=>'FA','ref'=>'Q1']], 'warehouse'=>[],
            'quotes'=>[['id'=>'Q1','value'=>12.50,'status'=>'Draft']], 'exchangeRates'=>[], 'versions'=>[]];
        $this->actingAs($admin)->putJson('/api/data',$snapshot,['X-App-Revision'=>'0'])->assertOk();
        $view = $this->actingAs($ls)->getJson('/api/data')->assertOk()->json('data');
        $this->assertEmpty($view['quotes']);
        $this->putJson('/api/data',$view,['X-App-Revision'=>'1'])->assertOk();
        $this->actingAs($admin)->getJson('/api/data')->assertJsonPath('data.tasks.0.role','FA')
            ->assertJsonPath('data.quotes.0.value',12.5);
        $this->assertDatabaseCount('app_state',1);
    }

    public function test_workspace_and_google_login_entry_points_load(): void
    {
        $this->get('/login')->assertOk()->assertSee('/auth/google');
        $this->actingAs($this->user('Admin'))->get('/')->assertOk()->assertSee('id="root"',false);
    }

    public function test_google_callback_keeps_existing_role_and_rejects_inactive_accounts(): void
    {
        $sales = $this->user('Sales');
        $google = (new \Laravel\Socialite\Two\User())->map([
            'id'=>'fixture-id','email'=>$sales->email,'name'=>'Google display name',
        ])->setRaw(['email_verified'=>true,'hd'=>'rnpexpress.co.th']);
        $driver = \Mockery::mock();
        $driver->shouldReceive('user')->twice()->andReturn($google);
        \Laravel\Socialite\Facades\Socialite::shouldReceive('driver')->with('google')->twice()->andReturn($driver);
        $this->get('/auth/google/callback')->assertRedirect('/');
        $this->assertAuthenticatedAs($sales);
        $this->post('/logout')->assertRedirect('/login');
        $sales->update(['status'=>'Inactive']);
        $this->get('/auth/google/callback')->assertForbidden();
        $this->assertGuest();
    }

    public function test_old_file_keys_and_supplier_documents_use_the_existing_private_disk(): void
    {
        $disk = \Illuminate\Support\Facades\Storage::fake('documents');
        $kam = $this->user('KAM');
        $key = (string) \Illuminate\Support\Str::uuid();
        $disk->put('invoice/Q1/legacy.pdf','original');
        \App\Models\FileRecord::create(['uuid'=>$key,'storage_key'=>'invoice/Q1/legacy.pdf',
            'quote_id'=>'Q1','kind'=>'invoice','file_name'=>'legacy.pdf','content_type'=>'application/pdf',
            'size'=>8,'uploaded_at'=>now(),'uploaded_by'=>$kam->email]);
        $this->actingAs($kam)->get('/api/files?key='.$key)->assertDownload('legacy.pdf');
        DB::table('app_state')->insert(['id'=>1,'payload'=>json_encode(['quotes'=>[['id'=>'Q1']]]),
            'revision'=>1,'updated_at'=>now(),'updated_by'=>'fixture']);
        $response = $this->post('/api/files',['quoteId'=>'Q1','kind'=>'supplier-document',
            'file'=>\Illuminate\Http\UploadedFile::fake()->create('supplier.pdf',1,'application/pdf')]);
        $response->assertOk();
        $this->get('/api/files?key='.$response->json('key'))->assertDownload('supplier.pdf');
        $this->actingAs($this->user('Sales'))->get('/api/files?key='.$key)->assertForbidden();
    }

    public function test_stale_shipment_does_not_modify_the_snapshot(): void
    {
        $opt = $this->user('OPT');
        $state = ['warehouse'=>[['id'=>'W1','quoteId'=>'Q1','status'=>'In Warehouse']],
            'requests'=>[['id'=>'REQ-1','customer'=>'Private']], 'tasks'=>[], 'quotes'=>[['id'=>'Q1']]];
        DB::table('app_state')->insert(['id'=>1,'revision'=>3,'payload'=>json_encode($state),
            'updated_at'=>now(),'updated_by'=>'fixture']);
        $this->actingAs($opt)->postJson('/api/warehouse/W1/ship',[],['X-App-Revision'=>'2'])->assertConflict();
        $this->assertDatabaseCount('app_state_backups',0);
        $this->postJson('/api/warehouse/W1/ship',[],['X-App-Revision'=>'3'])->assertOk()
            ->assertJsonCount(0,'data.requests')->assertJsonPath('revision',4);
    }
}
