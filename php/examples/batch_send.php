<?php

declare(strict_types=1);

// Send several messages in one request and handle a batch where some are accepted and some refused.
//
// sendBatch answers HTTP 200 whenever the request itself is fine, with one result per message in the order you
// sent them. A refused message does not throw: its result has ok set to false and an errorCode.

require __DIR__ . '/_common.php';

$sender = setting('EMAIL_FROM');
$recipient = setting('EMAIL_TO');

$messages = [
    ['from' => $sender, 'to' => $recipient, 'subject' => 'Batch 1 of 3', 'text' => 'The first message.'],
    // A stand-in for any message the API refuses: this sender is not on a verified domain.
    ['from' => 'Nobody <nobody@unverified.example.net>', 'to' => $recipient, 'subject' => 'Batch 2 of 3', 'text' => 'Refused.'],
    ['from' => $sender, 'to' => $recipient, 'subject' => 'Batch 3 of 3', 'text' => 'The third message.'],
];

$results = client()->emails->sendBatch($messages);

$sent = 0;
$refused = [];
foreach ($results as $i => $result) {
    if ($result['ok']) {
        $sent++;
        echo "sent    {$messages[$i]['subject']}: {$result['messageId']}\n";
    } else {
        $refused[] = $messages[$i];
        echo "refused {$messages[$i]['subject']}: code {$result['errorCode']}: {$result['message']}\n";
    }
}

echo $sent . ' sent, ' . count($refused) . " refused\n";
// Retry or report $refused yourself: the accepted messages are already on their way, and sending the whole
// batch again would deliver them twice.
