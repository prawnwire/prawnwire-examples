import { createClient, exitWith } from "../src/lib/config.js";

const prawnwire = createClient();

try {
  // Needs a key with the domains:read scope.
  const domains = await prawnwire.domains.list();
  if (domains.length === 0) console.log("No domains yet. Add one in the Prawnwire console.");
  for (const domain of domains) {
    console.log(`${domain.domain.padEnd(28)} ${domain.status.padEnd(10)} verified: ${domain.verifiedAt ?? "not yet"}`);
  }
} catch (error) {
  exitWith(error);
}
