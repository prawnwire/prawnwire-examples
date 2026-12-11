# frozen_string_literal: true

# Send one email with a text and an HTML body, a tag and some metadata.

require_relative '_common'

begin
  sent = client.emails.send(
    from: setting('EMAIL_FROM'),
    to: setting('EMAIL_TO'),
    subject: 'Hello from Prawnwire',
    text: 'This message was sent with the Prawnwire Ruby client.',
    html: '<p>This message was sent with the <strong>Prawnwire</strong> Ruby client.</p>',
    tag: 'basic-send',
    metadata: { 'example' => 'basic_send' }
  )
  puts "Sent #{sent[:message_id]} at #{sent[:submitted_at]}"
rescue Prawnwire::Error => e
  abort "The API refused the message: status #{e.status}, code #{e.code}: #{e.message}"
end
