<?php
namespace App\Http\Middleware;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
class RequireActiveUser {
    public function handle(Request $request, Closure $next): Response {
        if (!$request->user()) return $request->expectsJson() ? response()->json(['error'=>'Sign in required'],401) : redirect()->route('login');
        if (!$request->user()->isActive()) { auth()->logout(); $request->session()->invalidate(); return response()->json(['error'=>'Your RNP account is not active.'],403); }
        return $next($request);
    }
}
