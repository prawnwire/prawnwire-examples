<?php

namespace App\Mail;

use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Symfony\Component\Mailer\Header\MetadataHeader;
use Symfony\Component\Mailer\Header\TagHeader;
use Symfony\Component\Mime\Email;

class NoteMail extends Mailable
{
    public function __construct(private readonly string $noteSubject, private readonly string $note)
    {
    }

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: $this->noteSubject,
            // The prawnwire transport turns these two headers into the tag and the metadata of the API call.
            using: [
                function (Email $message): void {
                    $message->getHeaders()->add(new TagHeader('laravel-app'));
                    $message->getHeaders()->add(new MetadataHeader('source', 'send-route'));
                },
            ],
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.note',
            text: 'emails.note-text',
            with: ['note' => $this->note],
        );
    }
}
