# frozen_string_literal: true

# Shared setup for the examples: read .env, build the client, read a required setting.

require 'dotenv/load'
require 'prawnwire'

# A client for PRAWNWIRE_API_KEY. PRAWNWIRE_BASE_URL, when set, points it at another API (a local mock, say).
def client
  base_url = ENV.fetch('PRAWNWIRE_BASE_URL', '').strip
  base_url.empty? ? Prawnwire::Client.new : Prawnwire::Client.new(base_url: base_url)
end

# A required setting from the environment, or a clear exit.
def setting(name)
  value = ENV.fetch(name, '').strip
  abort "Set #{name} in .env or the environment (see .env.example)." if value.empty?
  value
end
