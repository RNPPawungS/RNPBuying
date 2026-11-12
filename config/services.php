<?php
return [
    'bootstrap_admin_email' => env('BOOTSTRAP_ADMIN_EMAIL'),
    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
        'redirect' => env('GOOGLE_REDIRECT_URI'),
        'workspace_domain' => env('GOOGLE_WORKSPACE_DOMAIN', 'rnpexpress.co.th'),
        // Comma-separated email domains allowed to sign in / be added as users (e.g. "rnpexpress.co.th,gmail.com").
        // Use "*" to allow any domain. Defaults to the Workspace domain only.
        'allowed_domains' => array_values(array_filter(array_map(
            fn ($d) => strtolower(trim($d)),
            explode(',', (string) env('GOOGLE_ALLOWED_DOMAINS', env('GOOGLE_WORKSPACE_DOMAIN', 'rnpexpress.co.th')))
        ))),
    ],
];
