<?php
namespace Tests\Feature;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;
use ZipArchive;
class ExportTest extends TestCase {
    use RefreshDatabase;
    public function test_only_admin_can_export_and_archive_excludes_credentials():void {
        $admin=User::create(['email'=>'admin@rnpexpress.co.th','name'=>'Admin','role'=>'Admin','status'=>'Active','created_by'=>'Test']);
        $fa=User::create(['email'=>'fa@rnpexpress.co.th','name'=>'FA','role'=>'FA','status'=>'Active','created_by'=>'Test']);
        DB::table('app_state')->insert(['id'=>1,'payload'=>json_encode(['requests'=>[['id'=>'R1']],'quotes'=>[]]),'revision'=>3,'updated_at'=>now(),'updated_by'=>'test']);
        $this->actingAs($fa)->get('/api/export')->assertForbidden();
        $this->actingAs($admin)->get('/api/export?part=db&cursor=1')->assertStatus(400);
        $response=$this->actingAs($admin)->get('/api/export?part=db')->assertOk()->assertHeader('Content-Type','application/zip');
        $zip=new ZipArchive(); $this->assertTrue($zip->open($response->baseResponse->getFile()->getPathname()));
        $manifest=json_decode($zip->getFromName('manifest.json'),true);
        $this->assertSame(3,$manifest['appStateRevision']); $this->assertSame(1,$manifest['collections']['requests']);
        $this->assertFalse($zip->getFromName('db/sessions.json'));
        $users=$zip->getFromName('db/users.json'); $this->assertStringContainsString('admin@rnpexpress.co.th',$users); $this->assertStringNotContainsString('remember_token',$users);
        $this->assertDatabaseHas('audit_records',['ref'=>'export','action'=>'Data exported']);
    }
}
