<?php

declare(strict_types=1);

// Newsletter contacts: add one with a consent statement, look it up, tag it.
//
// Needs a key with contacts:write and contacts:read, and an organization with Newsletters turned on.

require __DIR__ . '/_common.php';

$prawnwire = client();
$email = setting('EMAIL_TO');

// A new contact needs a consent statement: say how and when this person agreed to hear from you.
$result = $prawnwire->contacts->upsert([
    'email' => $email,
    'name' => 'Grace Example',
    'consentStatement' => 'Ticked the newsletter box on the sign-up form.',
    'tags' => ['newsletter'],
]);
echo ($result['created'] ? 'Created' : 'Updated') . " {$result['contact']['email']}\n";

$page = $prawnwire->contacts->list(['email' => $email]); // a lookup by email; total is null for it
echo 'Found ' . count($page['contacts']) . " contact(s) for $email\n";

$contact = $prawnwire->contacts->addTag($email, 'welcome-series');
echo 'Tags: ' . implode(', ', $contact['tags']) . "\n";
