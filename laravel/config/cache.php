<?php

return [

    // Used to remember which webhook events were answered. The file store works across requests and processes
    // on one machine; use Redis or the database when the app runs on several.
    'default' => env('CACHE_STORE', 'file'),

    'stores' => [
        'file' => [
            'driver' => 'file',
            'path' => storage_path('framework/cache/data'),
        ],
    ],

    'prefix' => env('CACHE_PREFIX', 'prawnwire-example-'),

];
