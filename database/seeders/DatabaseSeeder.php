<?php
namespace Database\Seeders;
use App\Models\User;
use Illuminate\Database\Seeder;
class DatabaseSeeder extends Seeder {
    public function run(): void {
        $email = strtolower((string) env('BOOTSTRAP_ADMIN_EMAIL'));
        if ($email) User::firstOrCreate(['email'=>$email], ['name'=>'RNP Administrator','role'=>'Admin','status'=>'Active','created_by'=>'Bootstrap']);
    }
}
