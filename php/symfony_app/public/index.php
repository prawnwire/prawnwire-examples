<?php

declare(strict_types=1);

use App\Kernel;
use Symfony\Component\HttpFoundation\Request;

require dirname(__DIR__) . '/vendor/autoload.php';

Dotenv\Dotenv::createUnsafeImmutable(dirname(__DIR__, 2))->safeLoad(); // the .env one folder up, shared with the other PHP apps

$kernel = new Kernel(getenv('APP_ENV') ?: 'prod', false);
$request = Request::createFromGlobals();
$response = $kernel->handle($request);
$response->send();
$kernel->terminate($request, $response);
