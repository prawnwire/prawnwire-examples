# frozen_string_literal: true

require_relative 'boot'

require 'rails'
require 'action_controller/railtie'
require 'action_mailer/railtie'

Bundler.require(*Rails.groups)
require 'dotenv/load'

module PrawnwireExample
  class Application < Rails::Application
    config.load_defaults 8.0
    config.api_only = true
    config.eager_load = false
    config.secret_key_base = ENV.fetch('SECRET_KEY_BASE', 'dev-only-secret-change-me')
    config.cache_store = :memory_store
    config.logger = Logger.new($stdout, level: :info)

    # Mail goes out through Prawnwire. The gem registers the :prawnwire delivery method when Rails is present.
    config.action_mailer.delivery_method = :prawnwire
    config.action_mailer.perform_deliveries = true
    config.action_mailer.raise_delivery_errors = true
    config.action_mailer.prawnwire_settings = {
      api_key: ENV.fetch('PRAWNWIRE_API_KEY', nil),
      base_url: ENV.fetch('PRAWNWIRE_BASE_URL', nil)
    }.compact
  end
end
