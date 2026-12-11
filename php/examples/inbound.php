<?php

declare(strict_types=1);

// An agent mailbox that answers its mail.
//
// Prawnwire POSTs an agent.message.received event to your endpoint when mail arrives in the mailbox. The event
// carries the mailbox and the message id, not the message. This endpoint:
//
// 1. verifies the signature on the raw body, before it parses anything,
// 2. reads the message by id,
// 3. replies in the same thread.
//
// Run it with the built-in server, then add the public address of /webhook as an endpoint with
// agentWebhooks->create(['url' => ..., 'events' => [...]]) and put the secret it returns in PRAWNWIRE_WEBHOOK_SECRET:
//
//   php -S 127.0.0.1:8000 examples/inbound.php
//
// Every request is a fresh PHP process, so nothing is remembered between deliveries. Prawnwire may deliver an
// event more than once: keep the ids you have answered (event['id']) in your database and skip repeats.

require __DIR__ . '/_common.php';

use Prawnwire\Exceptions\PrawnwireException;
use Prawnwire\Webhook;

/** Process one delivery and return the HTTP status to answer with. */
function handleDelivery(string $rawBody, string $signature): int
{
    if (!Webhook::verifySignature($rawBody, $signature, setting('PRAWNWIRE_WEBHOOK_SECRET'))) {
        return 400;
    }
    $event = json_decode($rawBody, true);
    if (!is_array($event) || !is_string($event['type'] ?? null)) {
        return 400;
    }
    $detail = $event['type'] === 'agent.message.received' ? ($event['data']['detail'] ?? null) : null;
    if (!is_array($detail) || !is_string($detail['mailbox'] ?? null) || !is_string($detail['messageId'] ?? null)) {
        return 204; // another event type
    }

    $mailbox = $detail['mailbox'];
    try {
        $mail = client()->agentMailboxes->messages->get($mailbox, $detail['messageId']);
        $fromUs = array_filter($mail['from'], static fn (array $sender): bool => $sender['address'] === $mailbox) !== [];
        if (!$fromUs) { // never answer ourselves
            client()->agentMailboxes->messages->send($mailbox, [
                'text' => 'Thanks for your message "' . $mail['subject'] . '". A person will read it and answer soon.',
                'replyToMessageId' => $mail['id'], // keeps the reply in the sender's thread
            ]);
        }
    } catch (PrawnwireException $error) {
        error_log("Could not answer the event: status {$error->status}, code {$error->errorCode}");

        return 500; // Prawnwire retries a delivery that was not answered with a 2xx
    }

    return 204;
}

if (parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) !== '/webhook') {
    http_response_code(404);
} elseif ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
} else {
    http_response_code(handleDelivery(
        (string) file_get_contents('php://input'),
        $_SERVER['HTTP_PRAWNWIRE_SIGNATURE'] ?? '',
    ));
}
