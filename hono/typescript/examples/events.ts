import { createClient, defaultTo, exitWith } from "../src/lib/config.js";

const prawnwire = createClient();
const email = process.argv[2] ?? defaultTo();

try {
  // Needs Newsletters turned on and a key with events:write. An event is about a contact, found by email or by
  // your own user id. The idempotency key makes a retry safe: the same key records the event once.
  const event = await prawnwire.events.send({
    name: "plan_upgraded",
    email,
    properties: { plan: "pro", seat_count: 5 },
    idempotencyKey: `plan-upgraded-${email}`,
  });
  console.log("Recorded", event.name, "for contact", event.contactId);
} catch (error) {
  exitWith(error);
}
