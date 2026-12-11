defmodule PrawnwirePhoenixWeb.CacheBodyReader do
  @moduledoc "Keeps the raw request body in `conn.assigns.raw_body` for `Plug.Parsers`."

  def read_body(conn, opts) do
    with {:ok, body, conn} <- Plug.Conn.read_body(conn, opts) do
      {:ok, body, update_in(conn.assigns[:raw_body], &[body | &1 || []])}
    end
  end

  @doc "The raw body of a request that `Plug.Parsers` has read."
  def raw_body(conn) do
    (conn.assigns[:raw_body] || []) |> Enum.reverse() |> IO.iodata_to_binary()
  end
end
