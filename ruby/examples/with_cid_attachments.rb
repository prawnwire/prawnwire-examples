# frozen_string_literal: true

# Embed an image in the HTML body with a Content-ID, so the mail shows it inline.

require_relative '_common'

logo = File.binread(File.expand_path('../assets/logo.png', __dir__))

sent = client.emails.send(
  from: setting('EMAIL_FROM'),
  to: setting('EMAIL_TO'),
  subject: 'An inline image',
  text: 'This message has an inline logo. Use an HTML capable mail app to see it.',
  # cid:logo points at the attachment whose content_id is "logo".
  html: '<p>Here is our logo:</p><p><img src="cid:logo" alt="Logo" width="48" height="48"></p>',
  attachments: [{ filename: 'logo.png', content: logo, content_type: 'image/png', content_id: 'logo' }]
)
puts "Sent #{sent[:message_id]}"
