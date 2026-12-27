<?php

declare(strict_types=1);

// Record an event for a contact, with an idempotency key.
//
// Needs a key with events:write, and an organization with Newsletters turned on.

require __DIR__ . '/_common.php';

use Prawnwire\Exceptions\PrawnwireException;

$email = $argv[1] ?? setting('EMAIL_TO');

try {
    // An event is about a contact, found by email or by your own user id. The same idempotency key records the
    // event once, so a retry is safe.
    $event = client()->events->send([
        'name' => 'plan_upgraded',
        'email' => $email,
        'properties' => ['plan' => 'pro', 'seat_count' => 5],
        'idempotencyKey' => "plan-upgraded-$email",
    ]);
} catch (PrawnwireException $error) {
    fwrite(STDERR, "The API refused the event: status {$error->status}, code {$error->errorCode}: {$error->getMessage()}\n");
    exit(1);
}
echo "Recorded {$event['name']} for contact {$event['contactId']}\n";
