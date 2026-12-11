# frozen_string_literal: true

# Newsletter contacts: add one with a consent statement, look it up, tag it.
#
# Needs a key with contacts:write and contacts:read, and an organization with Newsletters turned on.

require_relative '_common'

prawnwire = client
email = setting('EMAIL_TO')

# A new contact needs a consent statement: say how and when this person agreed to hear from you.
result = prawnwire.contacts.upsert(
  email: email,
  name: 'Grace Example',
  consent_statement: 'Ticked the newsletter box on the sign-up form.',
  tags: ['newsletter']
)
puts "#{result[:created] ? 'Created' : 'Updated'} #{result[:contact][:email]}"

page = prawnwire.contacts.list(email: email) # a lookup by email; total is nil for it
puts "Found #{page[:contacts].size} contact(s) for #{email}"

contact = prawnwire.contacts.add_tag(email: email, tag: 'welcome-series')
puts "Tags: #{contact[:tags].join(', ')}"
