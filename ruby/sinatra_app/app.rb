# frozen_string_literal: true

# A Sinatra app with a route that sends mail and a webhook route for an agent mailbox.
#
#   cd sinatra_app && bundle install && bundle exec ruby app.rb

require 'dotenv/load'
require 'json'
require 'set'
require 'sinatra/base'
require 'prawnwire'

class App < Sinatra::Base
  EMAIL_PATTERN = /\A[^@\s]{1,64}@[^@\s]+\.[^@\s]+\z/
  EMAIL_FROM = ENV.fetch('EMAIL_FROM')
  WEBHOOK_SECRET = ENV.fetch('PRAWNWIRE_WEBHOOK_SECRET')
  HANDLED = Set.new # event ids already answered (use a shared store with more than one process)

  # One client for the whole process: it holds no per-request state. A missing key stops the app at start.
  PRAWNWIRE = if ENV.fetch('PRAWNWIRE_BASE_URL', '').empty?
                Prawnwire::Client.new
              else
                Prawnwire::Client.new(base_url: ENV.fetch('PRAWNWIRE_BASE_URL'))
              end

  set :bind, '127.0.0.1'
  set :port, Integer(ENV.fetch('PORT', '4567'))
  set :show_exceptions, false # never show a stack trace, or an API error, to a client

  error do
    content_type :json
    [500, { error: 'server_error' }.to_json]
  end

  helpers do
    # What is wrong with the body of /send, by field. Empty when it is fine.
    def problems_with(data)
      return { body: 'must be a JSON object' } unless data.is_a?(Hash)

      found = {}
      to, subject, message = data.values_at('to', 'subject', 'message')
      found[:to] = 'must be an email address' unless to.is_a?(String) && to.length <= 254 && to.match?(EMAIL_PATTERN)
      found[:subject] = 'must be 1 to 200 characters on one line' unless subject.is_a?(String) &&
                                                                      subject.length.between?(1, 200) &&
                                                                      !subject.match?(/[\r\n]/)
      found[:message] = 'must be 1 to 5000 characters' unless message.is_a?(String) && message.length.between?(1, 5000)
      found
    end

    def json(status, body)
      content_type :json
      halt status, body.to_json
    end
  end

  post '/send' do
    data = begin
      JSON.parse(request.body.read)
    rescue JSON::ParserError
      nil
    end
    found = problems_with(data)
    json 400, { error: 'invalid_request', fields: found } unless found.empty?

    begin
      sent = PRAWNWIRE.emails.send(from: EMAIL_FROM, to: data['to'], subject: data['subject'], text: data['message'], tag: 'sinatra-app')
    rescue Prawnwire::Error => e
      warn "send failed: status=#{e.status} code=#{e.code}" # never log the message or the key
      json 502, { error: 'send_failed' }
    end
    json 202, { id: sent[:message_id] }
  end

  post '/webhooks/prawnwire' do
    raw_body = request.body.read # the exact bytes Prawnwire signed, before any parsing
    unless Prawnwire::Webhooks.verify_signature(payload: raw_body, header: request.env['HTTP_PRAWNWIRE_SIGNATURE'].to_s, secret: WEBHOOK_SECRET)
      halt 400
    end

    begin
      event = JSON.parse(raw_body)
      halt 400 unless event.is_a?(Hash)

      detail = event['type'] == 'agent.message.received' ? event.dig('data', 'detail') : nil
    rescue JSON::ParserError, TypeError
      halt 400
    end
    halt 204 if detail.nil? || HANDLED.include?(event['id'])

    mailbox = detail['mailbox']
    begin
      mail = PRAWNWIRE.agent_mailboxes.messages.get(mailbox, detail['messageId'])
      if mail[:from].none? { |sender| sender[:address] == mailbox }
        PRAWNWIRE.agent_mailboxes.messages.send(
          mailbox,
          text: "Thanks for your message \"#{mail[:subject]}\". A person will read it and answer soon.",
          reply_to_message_id: mail[:id]
        )
      end
    rescue Prawnwire::Error => e
      warn "reply failed: status=#{e.status} code=#{e.code}"
      halt 500 # Prawnwire retries a delivery that was not answered with a 2xx
    end
    HANDLED << event['id']
    halt 204
  end

  run! if app_file == $PROGRAM_NAME
end
