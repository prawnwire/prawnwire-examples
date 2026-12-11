# frozen_string_literal: true

class EmailsController < ApplicationController
  EMAIL_PATTERN = /\A[^@\s]{1,64}@[^@\s]+\.[^@\s]+\z/

  def create
    problems = problems_with(params)
    return render json: { error: 'invalid_request', fields: problems }, status: :bad_request unless problems.empty?

    NoteMailer.note(to: params[:to], subject: params[:subject], message: params[:message]).deliver_now
    render json: { status: 'sent' }, status: :accepted
  rescue Prawnwire::Error => e
    logger.error("send failed: status=#{e.status} code=#{e.code}") # never log the message or the key
    render json: { error: 'send_failed' }, status: :bad_gateway
  end

  private

  # What is wrong with the body of /send, by field. Empty when it is fine.
  def problems_with(data)
    found = {}
    to, subject, message = data.values_at(:to, :subject, :message)
    found[:to] = 'must be an email address' unless to.is_a?(String) && to.length <= 254 && to.match?(EMAIL_PATTERN)
    found[:subject] = 'must be 1 to 200 characters on one line' unless subject.is_a?(String) &&
                                                                    subject.length.between?(1, 200) &&
                                                                    !subject.match?(/[\r\n]/)
    found[:message] = 'must be 1 to 5000 characters' unless message.is_a?(String) && message.length.between?(1, 5000)
    found
  end
end
