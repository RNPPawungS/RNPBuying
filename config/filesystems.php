<?php
return [
    'default' => env('FILESYSTEM_DISK', 'documents'),
    'disks' => [
        'documents' => [
            'driver' => 'local',
            'root' => env('DOCUMENT_STORAGE_ROOT', storage_path('app/private/documents')),
            'serve' => false,
            'throw' => true,
        ],
        'local' => ['driver' => 'local', 'root' => storage_path('app/private'), 'serve' => false, 'throw' => false],
    ],
];
