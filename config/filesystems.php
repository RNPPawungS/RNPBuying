<?php
return [
    'default' => env('FILESYSTEM_DISK', 'documents'),
    'product_image_mb' => (int) env('MAX_PRODUCT_IMAGE_MB', 5),
    'document_mb' => (int) env('MAX_DOCUMENT_MB', 10),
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
