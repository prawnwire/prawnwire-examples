defmodule Examples.Env do
  @moduledoc """
  Reads the environment, builds the client and starts the little servers.
  Every example uses it.
  """

  @doc "A variable that has to be set. Stops the program when it is not."
  def fetch!(name) do
    case System.get_env(name) do
      value when value in [nil, ""] ->
        IO.puts(:stderr, "#{name} is not set: copy .env.example to .env and load it (see the README)")
        System.halt(1)

      value ->
        value
    end
  end

  @doc "A variable with a default."
  def get(name, default) do
    case System.get_env(name) do
      value when value in [nil, ""] -> default
      value -> value
    end
  end

  @doc "A client for the key in PRAWNWIRE_API_KEY, and the base URL in PRAWNWIRE_BASE_URL when it is set."
  def client do
    opts =
      case System.get_env("PRAWNWIRE_BASE_URL") do
        value when value in [nil, ""] -> []
        base_url -> [base_url: base_url]
      end

    Prawnwire.client(opts)
  end

  @doc """
  Unwraps `{:ok, value}`. On `{:error, error}` it prints what failed and stops the
  program. The SDK never puts the API key in an error, so printing it is safe.
  """
  def ok!({:ok, value}, _what), do: value

  def ok!({:error, %Prawnwire.Error{} = error}, what) do
    IO.puts(:stderr, "#{what} failed: status=#{error.status} code=#{inspect(error.code)} #{error.message}")
    System.halt(1)
  end

  @doc """
  Starts `plug` on the port in PORT (3000 when unset; 0 picks a free one), prints the
  address once it accepts connections, and returns the port.
  """
  def serve(plug) do
    port = String.to_integer(get("PORT", "3000"))
    {:ok, server} = Bandit.start_link(plug: plug, scheme: :http, port: port)
    {:ok, {_address, bound}} = ThousandIsland.listener_info(server)
    IO.puts("listening on :#{bound}")
    bound
  end
end
