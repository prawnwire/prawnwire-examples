# frozen_string_literal: true

# Send several messages in one request and handle a batch where some are accepted and some refused.
#
# send_batch answers HTTP 200 whenever the request itself is fine, with one result per message in the order you
# sent them. A refused message does not raise: its result has ok: false and an error_code.

require_relative '_common'

sender = setting('EMAIL_FROM')
recipient = setting('EMAIL_TO')

messages = [
  { from: sender, to: recipient, subject: 'Batch 1 of 3', text: 'The first message.' },
  # A stand-in for any message the API refuses: this sender is not on a verified domain.
  { from: 'Nobody <nobody@unverified.example.net>', to: recipient, subject: 'Batch 2 of 3', text: 'Refused.' },
  { from: sender, to: recipient, subject: 'Batch 3 of 3', text: 'The third message.' }
]

results = client.emails.send_batch(messages)

sent = []
refused = []
messages.zip(results).each do |message, result|
  if result[:ok]
    sent << result[:message_id]
    puts "sent    #{message[:subject]}: #{result[:message_id]}"
  else
    refused << message
    puts "refused #{message[:subject]}: code #{result[:error_code]}: #{result[:message]}"
  end
end

puts "#{sent.size} sent, #{refused.size} refused"
# Retry or report `refused` yourself: the accepted messages are already on their way, and sending the whole
# batch again would deliver them twice.
