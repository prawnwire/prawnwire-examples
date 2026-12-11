<?php

return [

    // The default mailer. MAIL_MAILER=prawnwire sends everything through Prawnwire.
    'default' => env('MAIL_MAILER', 'log'),

    'mailers' => [
        // The package registers the `prawnwire` transport. Its key and base URL come from config/prawnwire.php,
        // which reads PRAWNWIRE_API_KEY and PRAWNWIRE_BASE_URL.
        'prawnwire' => [
            'transport' => 'prawnwire',
        ],

        'log' => [
            'transport' => 'log',
            'channel' => env('MAIL_LOG_CHANNEL'),
        ],
    ],

    'from' => [
        'address' => env('MAIL_FROM_ADDRESS', 'hello@example.com'),
        'name' => env('MAIL_FROM_NAME', 'Example'),
    ],

];
