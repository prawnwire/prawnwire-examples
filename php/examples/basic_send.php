<?php

declare(strict_types=1);

// Send one email with a text and an HTML body, a tag and some metadata.

require __DIR__ . '/_common.php';

use Prawnwire\Exceptions\PrawnwireException;

try {
    $sent = client()->emails->send([
        'from' => setting('EMAIL_FROM'),
        'to' => setting('EMAIL_TO'),
        'subject' => 'Hello from Prawnwire',
        'text' => 'This message was sent with the Prawnwire PHP client.',
        'html' => '<p>This message was sent with the <strong>Prawnwire</strong> PHP client.</p>',
        'tag' => 'basic-send',
        'metadata' => ['example' => 'basic_send'],
    ]);
} catch (PrawnwireException $error) {
    fwrite(STDERR, "The API refused the message: status {$error->status}, code {$error->errorCode}: {$error->getMessage()}\n");
    exit(1);
}
echo "Sent {$sent['messageId']} at {$sent['submittedAt']}\n";
