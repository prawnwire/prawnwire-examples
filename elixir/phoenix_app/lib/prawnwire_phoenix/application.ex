defmodule PrawnwirePhoenix.Application do
  @moduledoc false
  use Application

  @impl true
  def start(_type, _args) do
    # Missing settings stop the app at startup, not on the first request. An empty
    # webhook secret would accept signatures anyone can make.
    for key <- [:from, :webhook_secret] do
      if Application.get_env(:prawnwire_phoenix, key) in [nil, ""] do
        raise "#{key} is not set: see .env.example in the examples folder"
      end
    end

    {:ok, supervisor} =
      Supervisor.start_link([PrawnwirePhoenixWeb.Endpoint], strategy: :one_for_one, name: PrawnwirePhoenix.Supervisor)

    {:ok, {_address, port}} = PrawnwirePhoenixWeb.Endpoint.server_info(:http)
    IO.puts("listening on :#{port}")
    {:ok, supervisor}
  end
end
