<?php
namespace App\Http\Controllers;
use Illuminate\Http\Request;
class WorkspaceController extends Controller {
    public function index(Request $request) { return view('workspace', ['user'=>$request->user()]); }
}
