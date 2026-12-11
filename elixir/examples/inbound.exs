# Inbound: an agent mailbox that answers its mail.
#
# Prawnwire POSTs an agent.message.received event to /webhook when mail arrives in an
# agent mailbox. The handler checks the signature on the raw body, reads the message by
# its id, and replies in the same thread.
#
# Register the endpoint (once) with Prawnwire.AgentWebhooks.create/2 and keep the secret
# it returns in PRAWNWIRE_WEBHOOK_SECRET. The key needs the agent_mailboxes scope, and
# the mailbox must be a kept one (it can send).
#
#   mix run examples/inbound.exs
alias Examples.Env
alias Prawnwire.AgentMailboxes.Messages

defmodule Inbound do
  use Plug.Router

  plug :match
  plug :dispatch

  post "/webhook" do
    config = :persistent_term.get(__MODULE__)

    # The signature covers the exact bytes Prawnwire sent, so read the body as bytes and
    # check it before parsing anything.
    with {:ok, body, conn} <- read_body(conn, length: 1_000_000),
         [signature] <- get_req_header(conn, "prawnwire-signature"),
         true <- Prawnwire.Webhooks.verify_signature(body, signature, config.secret) do
      handle(conn, Jason.decode(body), config.client)
    else
      {:more, _body, conn} -> send_resp(conn, 413, "")
      _ -> send_resp(conn, 401, "")
    end
  end

  match _ do
    send_resp(conn, 404, "")
  end

  defp handle(conn, {:ok, %{"type" => "agent.message.received"} = event}, client) do
    %{"mailbox" => mailbox, "messageId" => id} = event["data"]["detail"]

    with {:ok, message} <- Messages.get(client, mailbox, id),
         # Answer in the same thread. Subject and recipient are filled in from the original message.
         {:ok, _sent} <-
           Messages.send(client, mailbox, %{
             reply_to_message_id: message.id,
             text: "Thanks for writing. We got your message \"#{message.subject}\" and will get back to you soon."
           }) do
      send_resp(conn, 200, "")
    else
      {:error, %Prawnwire.Error{} = error} ->
        IO.puts(:stderr, "answering message #{id} failed: status=#{error.status} code=#{inspect(error.code)}")
        # A non-2xx answer makes Prawnwire deliver the event again later.
        send_resp(conn, 502, "")
    end
  end

  # Delivered, bounced and so on: nothing to do here.
  defp handle(conn, {:ok, %{}}, _client), do: send_resp(conn, 200, "")
  defp handle(conn, _not_an_event, _client), do: send_resp(conn, 400, "")
end

:persistent_term.put(Inbound, %{client: Env.client(), secret: Env.fetch!("PRAWNWIRE_WEBHOOK_SECRET")})
Env.serve(Inbound)

Process.sleep(:infinity)
