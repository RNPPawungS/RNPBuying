<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

class User extends Authenticatable
{
    use HasFactory, Notifiable;
    protected $fillable = ['google_subject','email','name','role','status','last_login_at','created_by'];
    protected $hidden = ['remember_token'];
    protected function casts(): array { return ['last_login_at' => 'datetime']; }
    public function isActive(): bool { return $this->status === 'Active'; }
}
