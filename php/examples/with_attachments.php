<?php

declare(strict_types=1);

// Send an email with two attachments: a file read from disk and one built in memory.

require __DIR__ . '/_common.php';

$assets = __DIR__ . '/../assets';

$sent = client()->emails->send([
    'from' => setting('EMAIL_FROM'),
    'to' => setting('EMAIL_TO'),
    'subject' => 'Your report',
    'text' => 'The report is attached as a CSV file, with a short note.',
    'attachments' => [
        // `data` is raw bytes, which the client encodes. `content` takes text you have already base64 encoded.
        ['filename' => 'report.csv', 'data' => (string) file_get_contents($assets . '/report.csv'), 'contentType' => 'text/csv'],
        ['filename' => 'note.txt', 'data' => "Thanks for reading.\n", 'contentType' => 'text/plain'],
    ],
]);
echo "Sent {$sent['messageId']}\n";
