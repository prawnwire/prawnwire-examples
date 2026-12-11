# frozen_string_literal: true

# List the organization's domains and whether each can send yet. Needs a key with the domains:read scope.

require_relative '_common'

client.domains.list.each do |domain|
  verified = domain[:verified_at] || 'not verified yet'
  puts format('%-24<domain>s %-10<status>s %<verified>s', domain: domain[:domain], status: domain[:status], verified: verified)
end
