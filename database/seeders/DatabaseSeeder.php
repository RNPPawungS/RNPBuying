<?php
namespace Database\Seeders;
use App\Models\User;
use Illuminate\Database\Seeder;
class DatabaseSeeder extends Seeder {
    public function run(): void {
        $email = strtolower((string) config('services.bootstrap_admin_email'));
        if ($email) User::firstOrCreate(['email'=>$email], ['name'=>'RNP Administrator','role'=>'Admin','status'=>'Active','created_by'=>'Bootstrap']);
    }
}
