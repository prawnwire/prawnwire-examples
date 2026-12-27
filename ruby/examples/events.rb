# frozen_string_literal: true

# Record an event for a contact, with an idempotency key.
#
# Needs a key with events:write, and an organization with Newsletters turned on.

require_relative '_common'

email = ARGV[0] || setting('EMAIL_TO')

begin
  # An event is about a contact, found by email or by your own user id. The same idempotency key records the
  # event once, so a retry is safe.
  event = client.events.send(
    name: 'plan_upgraded',
    email: email,
    properties: { plan: 'pro', seat_count: 5 },
    idempotency_key: "plan-upgraded-#{email}"
  )
  puts "Recorded #{event[:name]} for contact #{event[:contact_id]}"
rescue Prawnwire::Error => e
  abort "The API refused the event: status #{e.status}, code #{e.code}: #{e.message}"
end
