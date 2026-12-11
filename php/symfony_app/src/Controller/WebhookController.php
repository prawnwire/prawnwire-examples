<?php

declare(strict_types=1);

namespace App\Controller;

use Prawnwire\Client;
use Prawnwire\Exceptions\PrawnwireException;
use Prawnwire\Webhook;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Attribute\AsController;
use Symfony\Component\Routing\Attribute\Route;

#[AsController]
final class WebhookController
{
    public function __construct(private readonly Client $prawnwire)
    {
    }

    #[Route('/webhooks/prawnwire', methods: ['POST'])]
    public function receive(Request $request): Response
    {
        $rawBody = $request->getContent(); // the exact bytes Prawnwire signed, before any parsing
        if (!Webhook::verifySignature($rawBody, (string) $request->headers->get('Prawnwire-Signature', ''), (string) getenv('PRAWNWIRE_WEBHOOK_SECRET'))) {
            return new Response('', 400);
        }
        $event = json_decode($rawBody, true);
        if (!is_array($event) || !is_string($event['type'] ?? null)) {
            return new Response('', 400);
        }
        $detail = $event['type'] === 'agent.message.received' ? ($event['data']['detail'] ?? null) : null;
        if (!is_array($detail) || !is_string($detail['mailbox'] ?? null) || !is_string($detail['messageId'] ?? null)) {
            return new Response('', 204); // another event type
        }

        $mailbox = $detail['mailbox'];
        try {
            $mail = $this->prawnwire->agentMailboxes->messages->get($mailbox, $detail['messageId']);
            $fromUs = array_filter($mail['from'], static fn (array $sender): bool => $sender['address'] === $mailbox) !== [];
            if (!$fromUs) { // never answer ourselves
                $this->prawnwire->agentMailboxes->messages->send($mailbox, [
                    'text' => 'Thanks for your message "' . $mail['subject'] . '". A person will read it and answer soon.',
                    'replyToMessageId' => $mail['id'],
                ]);
            }
        } catch (PrawnwireException $error) {
            error_log("reply failed: status {$error->status}, code {$error->errorCode}");

            return new Response('', 500); // Prawnwire retries a delivery that was not answered with a 2xx
        }

        return new Response('', 204);
    }
}
