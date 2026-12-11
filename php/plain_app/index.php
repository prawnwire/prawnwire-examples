<?php

declare(strict_types=1);

// A plain PHP app, no framework: a route that sends mail and a webhook route for an agent mailbox.
//
//   php -S 127.0.0.1:8000 -t plain_app
//
// Every request is a fresh PHP process, so nothing is remembered between deliveries. Prawnwire may deliver an
// event more than once: keep the event ids you have answered in your database and skip repeats.

require __DIR__ . '/../vendor/autoload.php';

use Prawnwire\Exceptions\PrawnwireException;
use Prawnwire\Prawnwire;
use Prawnwire\Webhook;

Dotenv\Dotenv::createUnsafeImmutable(__DIR__ . '/..')->safeLoad();

/** @param array<string, mixed> $body */
function respond(int $status, array $body = []): never
{
    http_response_code($status);
    if ($body !== []) {
        header('Content-Type: application/json');
        echo json_encode($body);
    }
    exit;
}

/** What is wrong with the body of /send, by field. Empty when it is fine. */
function problemsWith(mixed $data): array
{
    if (!is_array($data) || array_is_list($data)) {
        return ['body' => 'must be a JSON object'];
    }
    $found = [];
    $to = $data['to'] ?? null;
    $subject = $data['subject'] ?? null;
    $message = $data['message'] ?? null;
    if (!is_string($to) || strlen($to) > 254 || filter_var($to, FILTER_VALIDATE_EMAIL) === false) {
        $found['to'] = 'must be an email address';
    }
    if (!is_string($subject) || $subject === '' || mb_strlen($subject) > 200 || preg_match('/[\r\n]/', $subject) === 1) {
        $found['subject'] = 'must be 1 to 200 characters on one line';
    }
    if (!is_string($message) || $message === '' || mb_strlen($message) > 5000) {
        $found['message'] = 'must be 1 to 5000 characters';
    }

    return $found;
}

$baseUrl = trim((string) getenv('PRAWNWIRE_BASE_URL'));
// A missing key stops the request with an exception that never shows the key.
$prawnwire = Prawnwire::client(baseUrl: $baseUrl === '' ? null : $baseUrl);

$method = $_SERVER['REQUEST_METHOD'];
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);

if ($path === '/send' && $method === 'POST') {
    $data = json_decode((string) file_get_contents('php://input'), true);
    $found = problemsWith($data);
    if ($found !== []) {
        respond(400, ['error' => 'invalid_request', 'fields' => $found]);
    }
    try {
        $sent = $prawnwire->emails->send([
            'from' => (string) getenv('EMAIL_FROM'),
            'to' => $data['to'],
            'subject' => $data['subject'],
            'text' => $data['message'],
            'tag' => 'plain-app',
        ]);
    } catch (PrawnwireException $error) {
        error_log("send failed: status {$error->status}, code {$error->errorCode}"); // never log the message or the key
        respond(502, ['error' => 'send_failed']);
    }
    respond(202, ['id' => $sent['messageId']]);
}

if ($path === '/webhooks/prawnwire' && $method === 'POST') {
    $rawBody = (string) file_get_contents('php://input'); // the exact bytes Prawnwire signed, before any parsing
    if (!Webhook::verifySignature($rawBody, $_SERVER['HTTP_PRAWNWIRE_SIGNATURE'] ?? '', (string) getenv('PRAWNWIRE_WEBHOOK_SECRET'))) {
        respond(400);
    }
    $event = json_decode($rawBody, true);
    if (!is_array($event) || !is_string($event['type'] ?? null)) {
        respond(400);
    }
    $detail = $event['type'] === 'agent.message.received' ? ($event['data']['detail'] ?? null) : null;
    if (!is_array($detail) || !is_string($detail['mailbox'] ?? null) || !is_string($detail['messageId'] ?? null)) {
        respond(204); // another event type
    }

    $mailbox = $detail['mailbox'];
    try {
        $mail = $prawnwire->agentMailboxes->messages->get($mailbox, $detail['messageId']);
        $fromUs = array_filter($mail['from'], static fn (array $sender): bool => $sender['address'] === $mailbox) !== [];
        if (!$fromUs) { // never answer ourselves
            $prawnwire->agentMailboxes->messages->send($mailbox, [
                'text' => 'Thanks for your message "' . $mail['subject'] . '". A person will read it and answer soon.',
                'replyToMessageId' => $mail['id'],
            ]);
        }
    } catch (PrawnwireException $error) {
        error_log("reply failed: status {$error->status}, code {$error->errorCode}");
        respond(500); // Prawnwire retries a delivery that was not answered with a 2xx
    }
    respond(204);
}

respond(404);
