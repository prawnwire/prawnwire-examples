<?php

declare(strict_types=1);

// A Slim app with a route that sends mail and a webhook route for an agent mailbox.
//
//   php -S 127.0.0.1:8000 -t slim_app/public
//
// The built-in server starts a fresh PHP process per request. With a long running server, keep the event ids you
// have answered in a shared store and skip repeats: Prawnwire may deliver an event more than once.

require __DIR__ . '/../../vendor/autoload.php';

use Prawnwire\Exceptions\PrawnwireException;
use Prawnwire\Prawnwire;
use Prawnwire\Webhook;
use Psr\Http\Message\ResponseInterface as Response;
use Psr\Http\Message\ServerRequestInterface as Request;
use Slim\Factory\AppFactory;

Dotenv\Dotenv::createUnsafeImmutable(__DIR__ . '/../..')->safeLoad();

$baseUrl = trim((string) getenv('PRAWNWIRE_BASE_URL'));
$prawnwire = Prawnwire::client(baseUrl: $baseUrl === '' ? null : $baseUrl);

/** @param array<string, mixed> $body */
$json = static function (Response $response, int $status, array $body = []): Response {
    if ($body !== []) {
        $response->getBody()->write((string) json_encode($body));
        $response = $response->withHeader('Content-Type', 'application/json');
    }

    return $response->withStatus($status);
};

/** What is wrong with the body of /send, by field. Empty when it is fine. */
$problemsWith = static function (mixed $data): array {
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
};

$app = AppFactory::create();
$app->addErrorMiddleware(false, true, true); // no stack traces in answers; errors go to the log

$app->post('/send', function (Request $request, Response $response) use ($prawnwire, $json, $problemsWith): Response {
    $data = json_decode((string) $request->getBody(), true);
    $found = $problemsWith($data);
    if ($found !== []) {
        return $json($response, 400, ['error' => 'invalid_request', 'fields' => $found]);
    }
    try {
        $sent = $prawnwire->emails->send([
            'from' => (string) getenv('EMAIL_FROM'),
            'to' => $data['to'],
            'subject' => $data['subject'],
            'text' => $data['message'],
            'tag' => 'slim-app',
        ]);
    } catch (PrawnwireException $error) {
        error_log("send failed: status {$error->status}, code {$error->errorCode}"); // never log the message or the key

        return $json($response, 502, ['error' => 'send_failed']);
    }

    return $json($response, 202, ['id' => $sent['messageId']]);
});

$app->post('/webhooks/prawnwire', function (Request $request, Response $response) use ($prawnwire, $json): Response {
    $rawBody = (string) $request->getBody(); // the exact bytes Prawnwire signed, before any parsing
    if (!Webhook::verifySignature($rawBody, $request->getHeaderLine('Prawnwire-Signature'), (string) getenv('PRAWNWIRE_WEBHOOK_SECRET'))) {
        return $json($response, 400);
    }
    $event = json_decode($rawBody, true);
    if (!is_array($event) || !is_string($event['type'] ?? null)) {
        return $json($response, 400);
    }
    $detail = $event['type'] === 'agent.message.received' ? ($event['data']['detail'] ?? null) : null;
    if (!is_array($detail) || !is_string($detail['mailbox'] ?? null) || !is_string($detail['messageId'] ?? null)) {
        return $json($response, 204); // another event type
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

        return $json($response, 500); // Prawnwire retries a delivery that was not answered with a 2xx
    }

    return $json($response, 204);
});

$app->run();
