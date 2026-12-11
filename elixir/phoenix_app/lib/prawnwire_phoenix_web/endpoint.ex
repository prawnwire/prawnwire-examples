defmodule PrawnwirePhoenixWeb.Endpoint do
  use Phoenix.Endpoint, otp_app: :prawnwire_phoenix

  # JSON only, at most 1 MB. The body reader keeps the raw bytes next to the parsed
  # document: a webhook signature covers the bytes, and parsing then re-encoding the JSON
  # changes them.
  plug Plug.Parsers,
    parsers: [:json],
    json_decoder: Phoenix.json_library(),
    length: 1_000_000,
    body_reader: {PrawnwirePhoenixWeb.CacheBodyReader, :read_body, []}

  plug PrawnwirePhoenixWeb.Router
end
