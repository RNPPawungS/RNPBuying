<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class FileRecord extends Model { public $timestamps=false; protected $guarded=[]; protected $casts=['uploaded_at'=>'datetime']; }
