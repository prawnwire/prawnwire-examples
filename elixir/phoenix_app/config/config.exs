import Config

config :prawnwire_phoenix, PrawnwirePhoenixWeb.Endpoint,
  adapter: Bandit.PhoenixAdapter,
  render_errors: [formats: [json: PrawnwirePhoenixWeb.ErrorJSON], layout: false]

config :phoenix, :json_library, Jason

config :logger, level: :warning
