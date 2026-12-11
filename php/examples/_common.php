<?php

declare(strict_types=1);

// Shared setup for the examples: read .env, build the client, read a required setting.

require __DIR__ . '/../vendor/autoload.php';

use Prawnwire\Client;
use Prawnwire\Prawnwire;

Dotenv\Dotenv::createUnsafeImmutable(__DIR__ . '/..')->safeLoad();

/** A client for PRAWNWIRE_API_KEY. PRAWNWIRE_BASE_URL, when set, points it at another API (a local mock, say). */
function client(): Client
{
    $baseUrl = trim((string) getenv('PRAWNWIRE_BASE_URL'));

    return Prawnwire::client(baseUrl: $baseUrl === '' ? null : $baseUrl);
}

/** A required setting from the environment, or a clear exit. */
function setting(string $name): string
{
    $value = trim((string) getenv($name));
    if ($value === '') {
        fwrite(STDERR, "Set $name in .env or the environment (see .env.example).\n");
        exit(1);
    }

    return $value;
}
