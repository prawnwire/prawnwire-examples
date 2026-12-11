<?php

declare(strict_types=1);

// Stop Gmail from folding a series of similar messages into one conversation.
//
// Gmail groups messages that share a subject and recipients. A unique X-Entity-Ref-ID header on every message
// makes each one look new to it, so each lands in its own thread. Use it for notifications that repeat, such as
// "New comment" or "Build finished".

require __DIR__ . '/_common.php';

foreach ([1, 2] as $number) {
    $sent = client()->emails->send([
        'from' => setting('EMAIL_FROM'),
        'to' => setting('EMAIL_TO'),
        'subject' => 'Build finished', // the same subject on purpose
        'text' => "Build number $number finished.",
        'headers' => ['X-Entity-Ref-ID' => bin2hex(random_bytes(16))],
    ]);
    echo "Sent {$sent['messageId']}\n";
}
