<?php
namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Laravel\Socialite\Facades\Socialite;

class AuthController extends Controller
{
    public function login() { return view('login'); }
    public function redirect() { return Socialite::driver('google')->scopes(['openid','profile','email'])->with(['prompt'=>'select_account'])->redirect(); }
    public function callback(Request $request) {
        $google = Socialite::driver('google')->user();
        $raw = $google->user ?? [];
        $workspace = strtolower((string) config('services.google.workspace_domain'));
        $allowed = (array) config('services.google.allowed_domains', [$workspace]);
        $email = strtolower((string) $google->getEmail());
        $emailDomain = substr(strrchr($email, '@') ?: '', 1);
        abort_unless($raw['email_verified'] ?? false, 403, 'Your Google email address is not verified.');
        abort_unless(in_array('*', $allowed, true) || in_array($emailDomain, $allowed, true), 403, 'This email domain is not permitted.');
        // Company-domain accounts must still come from the Workspace tenant (hd claim).
        if ($emailDomain === $workspace) {
            abort_unless(strtolower((string)($raw['hd'] ?? '')) === $workspace, 403, 'Use an authorized RNP Google Workspace account.');
        }
        $user = User::where('email', $email)->first();
        abort_unless($user && $user->isActive(), 403, 'Your account has not been activated by an RNP Admin.');
        $user->forceFill(['google_subject'=>$google->getId(), 'last_login_at'=>now()])->save();
        Auth::login($user, false); $request->session()->regenerate();
        return redirect()->route('workspace');
    }
    public function logout(Request $request) { Auth::logout(); $request->session()->invalidate(); $request->session()->regenerateToken(); return redirect()->route('login'); }
}
