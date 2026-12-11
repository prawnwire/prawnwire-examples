# frozen_string_literal: true

class ApplicationController < ActionController::API
  rescue_from ActionDispatch::Http::Parameters::ParseError do
    render json: { error: 'invalid_request' }, status: :bad_request
  end
end
