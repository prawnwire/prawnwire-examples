<?php

namespace App\Listeners;

use Illuminate\Support\Facades\Cache;
use Prawnwire\Laravel\Events\AgentMessageReceived;
use Prawnwire\Laravel\Facades\Prawnwire;

/**
 * The inbound agent mailbox: when mail arrives, read it by id and answer in its thread.
 *
 * Laravel finds this listener by the type of the argument of handle(). The package has already checked the
 * signature on the raw body before the event fires, and answers 204. An exception thrown here becomes a 500,
 * which makes Prawnwire deliver the event again.
 */
class ReplyToInboundMessage
{
    public function handle(AgentMessageReceived $event): void
    {
        $detail = $event->data()['detail'] ?? null;
        if (!is_array($detail) || !is_string($detail['mailbox'] ?? null) || !is_string($detail['messageId'] ?? null)) {
            return;
        }
        $key = 'answered-event-' . $event->id();
        if (Cache::has($key)) { // Prawnwire may deliver an event more than once
            return;
        }

        $mailbox = $detail['mailbox'];
        $mail = Prawnwire::agentMailboxes()->messages->get($mailbox, $detail['messageId']);
        $fromUs = array_filter($mail['from'], static fn (array $sender): bool => $sender['address'] === $mailbox) !== [];
        if (!$fromUs) { // never answer ourselves
            Prawnwire::agentMailboxes()->messages->send($mailbox, [
                'text' => 'Thanks for your message "' . $mail['subject'] . '". A person will read it and answer soon.',
                'replyToMessageId' => $mail['id'], // keeps the reply in the sender's thread
            ]);
        }
        Cache::put($key, true, now()->addDay());
    }
}
