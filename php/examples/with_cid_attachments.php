<?php

declare(strict_types=1);

// Embed an image in the HTML body with a Content-ID, so the mail shows it inline.

require __DIR__ . '/_common.php';

$sent = client()->emails->send([
    'from' => setting('EMAIL_FROM'),
    'to' => setting('EMAIL_TO'),
    'subject' => 'An inline image',
    'text' => 'This message has an inline logo. Use an HTML capable mail app to see it.',
    // cid:logo points at the attachment whose contentId is "logo".
    'html' => '<p>Here is our logo:</p><p><img src="cid:logo" alt="Logo" width="48" height="48"></p>',
    'attachments' => [
        ['filename' => 'logo.png', 'data' => (string) file_get_contents(__DIR__ . '/../assets/logo.png'), 'contentType' => 'image/png', 'contentId' => 'logo'],
    ],
]);
echo "Sent {$sent['messageId']}\n";
