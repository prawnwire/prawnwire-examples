# frozen_string_literal: true

class NoteMailer < ApplicationMailer
  def note(to:, subject:, message:)
    @message = message
    headers['X-Prawnwire-Tag'] = 'rails-app' # becomes the tag of the API call, not a header
    mail(to: to, subject: subject)
  end
end
