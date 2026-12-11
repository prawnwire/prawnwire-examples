<?php

declare(strict_types=1);

namespace App\Controller;

use Prawnwire\Client;
use Prawnwire\Exceptions\PrawnwireException;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Attribute\AsController;
use Symfony\Component\Routing\Attribute\Route;

#[AsController]
final class EmailController
{
    public function __construct(private readonly Client $prawnwire)
    {
    }

    #[Route('/send', methods: ['POST'])]
    public function send(Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $found = $this->problemsWith($data);
        if ($found !== []) {
            return new JsonResponse(['error' => 'invalid_request', 'fields' => $found], 400);
        }
        try {
            $sent = $this->prawnwire->emails->send([
                'from' => (string) getenv('EMAIL_FROM'),
                'to' => $data['to'],
                'subject' => $data['subject'],
                'text' => $data['message'],
                'tag' => 'symfony-app',
            ]);
        } catch (PrawnwireException $error) {
            error_log("send failed: status {$error->status}, code {$error->errorCode}"); // never log the message or the key

            return new JsonResponse(['error' => 'send_failed'], 502);
        }

        return new JsonResponse(['id' => $sent['messageId']], 202);
    }

    /** What is wrong with the body of /send, by field. Empty when it is fine. */
    private function problemsWith(mixed $data): array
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
}
