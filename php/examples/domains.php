<?php

declare(strict_types=1);

// List the organization's domains and whether each can send yet. Needs a key with the domains:read scope.

require __DIR__ . '/_common.php';

foreach (client()->domains->list() as $domain) {
    printf("%-24s %-10s %s\n", $domain['domain'], $domain['status'], $domain['verifiedAt'] ?? 'not verified yet');
}
