<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class AppState extends Model { public $timestamps=false; protected $table='app_state'; protected $guarded=[]; protected $casts=['payload'=>'array']; }
