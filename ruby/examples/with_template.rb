# frozen_string_literal: true

# Send a message with a template: write the template once, then send it with the values for each message.
# Run once with --create to make the template. Its alias is "receipt".

require_relative '_common'

prawnwire = client

begin
  if ARGV.include?('--create')
    prawnwire.templates.create(
      name: 'Receipt',
      alias_: 'receipt',
      subject: 'Receipt {{receipt_id}}',
      html_body: '<p>Hi {{name}}, thanks for your order {{receipt_id}}.</p>',
      text_body: 'Hi {{name}}, thanks for your order {{receipt_id}}.'
    )
    puts 'Created the receipt template'
  end

  # The keys of template_model are yours and are never renamed. A value the template writes outside any section
  # is required: leave receipt_id out and the API refuses with code 1120.
  sent = prawnwire.emails.send_with_template(
    from: setting('EMAIL_FROM'),
    to: setting('EMAIL_TO'),
    template_alias: 'receipt',
    template_model: { name: 'Grace', receipt_id: 'R-1042', items: [{ title: 'Seat', price: '$5' }] },
    tag: 'with-template'
  )
  puts "Sent #{sent[:message_id]} at #{sent[:submitted_at]}"
rescue Prawnwire::Error => e
  abort "The API refused the message: status #{e.status}, code #{e.code}: #{e.message}"
end
