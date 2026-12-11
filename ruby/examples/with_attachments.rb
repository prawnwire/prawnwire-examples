# frozen_string_literal: true

# Send an email with two attachments: a file read from disk and one built in memory.

require_relative '_common'

assets = File.expand_path('../assets', __dir__)

sent = client.emails.send(
  from: setting('EMAIL_FROM'),
  to: setting('EMAIL_TO'),
  subject: 'Your report',
  text: 'The report is attached as a CSV file, with a short note.',
  attachments: [
    # content can be raw bytes in a binary String (the client encodes them) or text you have already base64 encoded.
    { filename: 'report.csv', content: File.binread(File.join(assets, 'report.csv')), content_type: 'text/csv' },
    { filename: 'note.txt', content: "Thanks for reading.\n".b, content_type: 'text/plain' }
  ]
)
puts "Sent #{sent[:message_id]}"
