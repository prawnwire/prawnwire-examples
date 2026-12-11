<?php

declare(strict_types=1);

namespace App;

use Prawnwire\Client;
use Prawnwire\Prawnwire;

final class PrawnwireFactory
{
    /** A client for PRAWNWIRE_API_KEY. PRAWNWIRE_BASE_URL, when set, points it at another API. */
    public static function create(): Client
    {
        $baseUrl = trim((string) getenv('PRAWNWIRE_BASE_URL'));

        return Prawnwire::client(baseUrl: $baseUrl === '' ? null : $baseUrl);
    }
}
