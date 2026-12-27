<?php

declare(strict_types=1);

// Send a message with a template: write the template once, then send it with the values for each message.
// Run once with --create to make the template. Its alias is "receipt".

require __DIR__ . '/_common.php';

use Prawnwire\Exceptions\PrawnwireException;

try {
    if (in_array('--create', $argv, true)) {
        client()->templates->create([
            'name' => 'Receipt',
            'alias' => 'receipt',
            'subject' => 'Receipt {{receipt_id}}',
            'htmlBody' => '<p>Hi {{name}}, thanks for your order {{receipt_id}}.</p>',
            'textBody' => 'Hi {{name}}, thanks for your order {{receipt_id}}.',
        ]);
        echo "Created the receipt template\n";
    }

    // The keys of templateModel are yours and are never renamed. A value the template writes outside any section
    // is required: leave receipt_id out and the API refuses with code 1120.
    $sent = client()->emails->sendWithTemplate([
        'from' => setting('EMAIL_FROM'),
        'to' => setting('EMAIL_TO'),
        'templateAlias' => 'receipt',
        'templateModel' => ['name' => 'Grace', 'receipt_id' => 'R-1042', 'items' => [['title' => 'Seat', 'price' => '$5']]],
        'tag' => 'with-template',
    ]);
} catch (PrawnwireException $error) {
    fwrite(STDERR, "The API refused the message: status {$error->status}, code {$error->errorCode}: {$error->getMessage()}\n");
    exit(1);
}
echo "Sent {$sent['messageId']} at {$sent['submittedAt']}\n";
