defmodule PrawnwirePhoenixWeb.MailController do
  use Phoenix.Controller, formats: [:json]
  require Logger

  alias PrawnwirePhoenix.Mail
  alias PrawnwirePhoenixWeb.CacheBodyReader

  @doc "`POST /send` with `{\"to\": \"...\", \"subject\": \"...\", \"text\": \"...\"}`."
  def create(conn, _params) do
    # body_params, not params: path and query parameters must not count as input.
    case Mail.send_email(conn.body_params) do
      {:ok, message_id} -> json(conn, %{messageId: message_id})
      {:invalid, message} -> conn |> put_status(400) |> json(%{error: message})
      :failed -> conn |> put_status(502) |> json(%{error: "the email could not be sent"})
    end
  end

  @doc "`POST /webhook`: signed Prawnwire events. A bad signature gets a 401."
  def webhook(conn, _params) do
    signature = conn |> Plug.Conn.get_req_header("prawnwire-signature") |> List.first("")

    if Mail.verify_webhook(CacheBodyReader.raw_body(conn), signature) do
      handle_event(conn.body_params)
      json(conn, %{received: true})
    else
      conn |> put_status(401) |> json(%{error: "invalid signature"})
    end
  end

  defp handle_event(%{"type" => "agent.message.received", "id" => id, "data" => %{"detail" => detail}}) do
    Logger.warning("event #{id}: mail arrived in #{detail["mailbox"]} (message #{detail["messageId"]})")
  end

  defp handle_event(event), do: Logger.warning("event #{event["id"]}: #{event["type"]} ignored")
end
