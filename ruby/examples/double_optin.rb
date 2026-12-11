# frozen_string_literal: true

# Double opt-in: your app sends its own confirmation link, and adds the contact only once it is clicked.
#
#   ruby examples/double_optin.rb subscribe grace@example.org
#   ruby examples/double_optin.rb confirm <token from the link in the email>
#
# The link carries a signed token: the address and an expiry time, signed with DOUBLE_OPTIN_SECRET, so the app
# needs no database to remember who asked. In a real app `subscribe` runs in your sign-up route and `confirm` in
# the route the link points at. Only `confirm` touches the contact list, and it records a consent statement.

require 'base64'
require 'openssl'
require_relative '_common'

def sign(payload, secret)
  OpenSSL::HMAC.hexdigest('SHA256', secret, payload)
end

# A token for +email+ that stops working +ttl_seconds+ from now.
def make_token(email, secret, ttl_seconds, now: Time.now.to_i)
  payload = Base64.urlsafe_encode64("#{email}|#{now + ttl_seconds}", padding: false)
  "#{payload}.#{sign(payload, secret)}"
end

# The address in a genuine, unexpired token, or nil.
def read_token(token, secret, now: Time.now.to_i)
  payload, signature = token.split('.', 2)
  return nil if payload.to_s.empty? || signature.to_s.empty?
  return nil unless OpenSSL.secure_compare(signature, sign(payload, secret))

  email, _, expires = Base64.urlsafe_decode64(payload).rpartition('|')
  Integer(expires) < now ? nil : email
rescue ArgumentError
  nil
end

# Send the confirmation email. Nothing is stored and the contact is not added yet.
def subscribe(email)
  ttl = Integer(ENV.fetch('OPTIN_TTL_SECONDS', '3600'))
  token = make_token(email, setting('DOUBLE_OPTIN_SECRET'), ttl)
  link = "#{ENV.fetch('APP_URL', 'http://localhost:8000')}/confirm?token=#{token}"
  client.emails.send(
    from: setting('EMAIL_FROM'),
    to: email,
    subject: 'Confirm your subscription',
    text: "Confirm your subscription by opening this link: #{link}\n\nIf you did not ask for this, ignore this email.",
    html: "<p><a href=\"#{link}\">Confirm your subscription</a></p><p>If you did not ask for this, ignore this email.</p>",
    tag: 'double-optin'
  )
  puts "Confirmation link sent to #{email}"
end

# Add the contact, with a consent statement, when the token is genuine and unexpired.
def confirm(token)
  email = read_token(token, setting('DOUBLE_OPTIN_SECRET'))
  abort 'This confirmation link is invalid or has expired. Ask for a new one.' if email.nil?

  result = client.contacts.upsert(
    email: email,
    consent_statement: "#{email} confirmed the newsletter subscription by opening the link sent to this address.",
    tags: ['newsletter']
  )
  puts "#{result[:created] ? 'Added' : 'Updated'} #{result[:contact][:email]}"
rescue Prawnwire::Error => e
  abort "Could not add the contact: status #{e.status}, code #{e.code}"
end

case ARGV
in ['subscribe', email] then subscribe(email)
in ['confirm', token] then confirm(token)
else abort 'Usage: double_optin.rb subscribe EMAIL | confirm TOKEN'
end
