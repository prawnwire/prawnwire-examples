# frozen_string_literal: true

# Stop Gmail from folding a series of similar messages into one conversation.
#
# Gmail groups messages that share a subject and recipients. A unique X-Entity-Ref-ID header on every message
# makes each one look new to it, so each lands in its own thread. Use it for notifications that repeat, such as
# "New comment" or "Build finished".

require 'securerandom'
require_relative '_common'

[1, 2].each do |number|
  sent = client.emails.send(
    from: setting('EMAIL_FROM'),
    to: setting('EMAIL_TO'),
    subject: 'Build finished', # the same subject on purpose
    text: "Build number #{number} finished.",
    headers: { 'X-Entity-Ref-ID' => SecureRandom.uuid }
  )
  puts "Sent #{sent[:message_id]}"
end
