import Config

# Everything comes from the environment: PRAWNWIRE_API_KEY (read by the client itself),
# EMAIL_FROM, PRAWNWIRE_WEBHOOK_SECRET, and optionally PRAWNWIRE_BASE_URL and PORT.
config :prawnwire_phoenix, PrawnwirePhoenixWeb.Endpoint,
  server: true,
  http: [ip: {0, 0, 0, 0}, port: String.to_integer(System.get_env("PORT") || "4000")]

config :prawnwire_phoenix,
  from: System.get_env("EMAIL_FROM"),
  webhook_secret: System.get_env("PRAWNWIRE_WEBHOOK_SECRET")

if base_url = System.get_env("PRAWNWIRE_BASE_URL") do
  config :prawnwire, base_url: base_url
end
