# frozen_string_literal: true

# An agent mailbox that answers its mail.
#
# Prawnwire POSTs an agent.message.received event to your endpoint when mail arrives in the mailbox. The event
# carries the mailbox and the message id, not the message. This server:
#
# 1. verifies the signature on the raw body, before it parses anything,
# 2. reads the message by id,
# 3. replies in the same thread.
#
# Run it, then add the public address of /webhook as an endpoint with
# client.agent_webhooks.create(url: ..., events: [...]) and put the secret it returns in PRAWNWIRE_WEBHOOK_SECRET.

require 'json'
require 'set'
require 'webrick'
require_relative '_common'

CLIENT = client
HANDLED = Set.new # event ids already answered; Prawnwire may deliver an event more than once

# Process one delivery and return the HTTP status to answer with.
def handle_delivery(raw_body, signature)
  secret = setting('PRAWNWIRE_WEBHOOK_SECRET')
  return 400 unless Prawnwire::Webhooks.verify_signature(payload: raw_body, header: signature, secret: secret)

  event = JSON.parse(raw_body)
  return 400 unless event.is_a?(Hash)

  detail = event['type'] == 'agent.message.received' ? event.dig('data', 'detail') : nil
  return 204 if detail.nil? || HANDLED.include?(event['id']) # another event type, or one we already answered

  mailbox = detail['mailbox']
  mail = CLIENT.agent_mailboxes.messages.get(mailbox, detail['messageId'])
  if mail[:from].none? { |sender| sender[:address] == mailbox } # never answer ourselves
    CLIENT.agent_mailboxes.messages.send(
      mailbox,
      text: "Thanks for your message \"#{mail[:subject]}\". A person will read it and answer soon.",
      reply_to_message_id: mail[:id] # keeps the reply in the sender's thread
    )
  end
  HANDLED << event['id']
  204
rescue JSON::ParserError, TypeError
  400
rescue Prawnwire::Error => e
  warn "Could not answer the event: status #{e.status}, code #{e.code}"
  500 # Prawnwire retries a delivery that was not answered with a 2xx
end

port = Integer(ENV.fetch('PORT', '8000'))
server = WEBrick::HTTPServer.new(Port: port, BindAddress: '127.0.0.1', AccessLog: [])
server.mount_proc('/webhook') do |request, response|
  if request.request_method == 'POST'
    response.status = handle_delivery(request.body.to_s, request['Prawnwire-Signature'].to_s)
  else
    response.status = 405
  end
end
trap('INT') { server.shutdown }
trap('TERM') { server.shutdown }
$stdout.sync = true
puts "Listening on http://127.0.0.1:#{port}/webhook"
server.start
