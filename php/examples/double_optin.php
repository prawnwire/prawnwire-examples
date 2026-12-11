<?php

declare(strict_types=1);

// Double opt-in: your app sends its own confirmation link, and adds the contact only once it is clicked.
//
//   php examples/double_optin.php subscribe grace@example.org
//   php examples/double_optin.php confirm <token from the link in the email>
//
// The link carries a signed token: the address and an expiry time, signed with DOUBLE_OPTIN_SECRET, so the app
// needs no database to remember who asked. In a real app `subscribe` runs in your sign-up route and `confirm` in
// the route the link points at. Only `confirm` touches the contact list, and it records a consent statement.

require __DIR__ . '/_common.php';

use Prawnwire\Exceptions\PrawnwireException;

function base64url(string $data): string
{
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

/** A token for $email that stops working $ttlSeconds from now. */
function makeToken(string $email, string $secret, int $ttlSeconds, ?int $now = null): string
{
    $payload = base64url($email . '|' . (($now ?? time()) + $ttlSeconds));

    return $payload . '.' . hash_hmac('sha256', $payload, $secret);
}

/** The address in a genuine, unexpired token, or null. */
function readToken(string $token, string $secret, ?int $now = null): ?string
{
    [$payload, $signature] = array_pad(explode('.', $token, 2), 2, '');
    if ($payload === '' || !hash_equals(hash_hmac('sha256', $payload, $secret), $signature)) {
        return null;
    }
    $decoded = base64_decode(strtr($payload, '-_', '+/'), true);
    $bar = $decoded === false ? false : strrpos($decoded, '|');
    if ($decoded === false || $bar === false) {
        return null;
    }
    $expires = substr($decoded, $bar + 1);

    return ctype_digit($expires) && (int) $expires >= ($now ?? time()) ? substr($decoded, 0, $bar) : null;
}

/** Send the confirmation email. Nothing is stored and the contact is not added yet. */
function subscribe(string $email): void
{
    $ttl = (int) (getenv('OPTIN_TTL_SECONDS') ?: 3600);
    $token = makeToken($email, setting('DOUBLE_OPTIN_SECRET'), $ttl);
    $link = (getenv('APP_URL') ?: 'http://localhost:8000') . '/confirm?token=' . $token;
    client()->emails->send([
        'from' => setting('EMAIL_FROM'),
        'to' => $email,
        'subject' => 'Confirm your subscription',
        'text' => "Confirm your subscription by opening this link: $link\n\nIf you did not ask for this, ignore this email.",
        'html' => '<p><a href="' . $link . '">Confirm your subscription</a></p><p>If you did not ask for this, ignore this email.</p>',
        'tag' => 'double-optin',
    ]);
    echo "Confirmation link sent to $email\n";
}

/** Add the contact, with a consent statement, when the token is genuine and unexpired. */
function confirm(string $token): void
{
    $email = readToken($token, setting('DOUBLE_OPTIN_SECRET'));
    if ($email === null) {
        fwrite(STDERR, "This confirmation link is invalid or has expired. Ask for a new one.\n");
        exit(1);
    }
    try {
        $result = client()->contacts->upsert([
            'email' => $email,
            'consentStatement' => "$email confirmed the newsletter subscription by opening the link sent to this address.",
            'tags' => ['newsletter'],
        ]);
    } catch (PrawnwireException $error) {
        fwrite(STDERR, "Could not add the contact: status {$error->status}, code {$error->errorCode}\n");
        exit(1);
    }
    echo ($result['created'] ? 'Added' : 'Updated') . " {$result['contact']['email']}\n";
}

if (($argv[1] ?? '') === 'subscribe' && count($argv) === 3) {
    subscribe($argv[2]);
} elseif (($argv[1] ?? '') === 'confirm' && count($argv) === 3) {
    confirm($argv[2]);
} else {
    fwrite(STDERR, "Usage: double_optin.php subscribe EMAIL | confirm TOKEN\n");
    exit(1);
}
