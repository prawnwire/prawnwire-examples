# frozen_string_literal: true

class WebhooksController < ApplicationController
  # One client for the whole process: it holds no per-request state.
  CLIENT = Prawnwire::Client.new(**{ base_url: ENV.fetch('PRAWNWIRE_BASE_URL', nil) }.compact)

  def create
    raw_body = request.raw_post # the exact bytes Prawnwire signed, before any parsing
    valid = Prawnwire::Webhooks.verify_signature(
      payload: raw_body,
      header: request.headers['Prawnwire-Signature'].to_s,
      secret: ENV.fetch('PRAWNWIRE_WEBHOOK_SECRET')
    )
    return head :bad_request unless valid

    event = JSON.parse(raw_body)
    return head :bad_request unless event.is_a?(Hash)

    detail = event['type'] == 'agent.message.received' ? event.dig('data', 'detail') : nil
    return head :no_content if detail.nil? || Rails.cache.exist?("prawnwire-event-#{event['id']}")

    answer(detail)
    Rails.cache.write("prawnwire-event-#{event['id']}", true, expires_in: 1.day) # use a shared cache with more than one process
    head :no_content
  rescue JSON::ParserError, TypeError
    head :bad_request
  rescue Prawnwire::Error => e
    logger.error("reply failed: status=#{e.status} code=#{e.code}")
    head :internal_server_error # Prawnwire retries a delivery that was not answered with a 2xx
  end

  private

  def answer(detail)
    mailbox = detail['mailbox']
    mail = CLIENT.agent_mailboxes.messages.get(mailbox, detail['messageId'])
    return unless mail[:from].none? { |sender| sender[:address] == mailbox }

    CLIENT.agent_mailboxes.messages.send(
      mailbox,
      text: "Thanks for your message \"#{mail[:subject]}\". A person will read it and answer soon.",
      reply_to_message_id: mail[:id]
    )
  end
end
