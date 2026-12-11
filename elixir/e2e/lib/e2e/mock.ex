defmodule E2E.Mock do
  @moduledoc """
  A small stand-in for the Prawnwire API. It records every request it gets and answers the
  routes the examples use. No network, no real key.
  """
  @behaviour Plug

  @api_key "pw_test_e2e_not_a_real_key"

  def api_key, do: @api_key

  @doc "Starts the mock on a free port and returns its base URL."
  def start do
    {:ok, _} = Agent.start_link(fn -> %{calls: [], sent: 0} end, name: __MODULE__)
    {:ok, server} = Bandit.start_link(plug: __MODULE__, scheme: :http, ip: {127, 0, 0, 1}, port: 0)
    {:ok, {_address, port}} = ThousandIsland.listener_info(server)
    "http://127.0.0.1:#{port}/v1"
  end

  @doc "The requests since the last call, oldest first. Forgets them."
  def take do
    Agent.get_and_update(__MODULE__, fn state -> {Enum.reverse(state.calls), %{state | calls: []}} end)
  end

  @impl true
  def init(opts), do: opts

  @impl true
  def call(conn, _opts) do
    {:ok, raw, conn} = Plug.Conn.read_body(conn, length: 10_000_000)
    body = with {:ok, decoded} <- Jason.decode(raw), do: decoded, else: (_ -> nil)
    auth = conn |> Plug.Conn.get_req_header("authorization") |> List.first()

    # conn.request_path is the path as sent on the wire, percent-encoding and all.
    call = %{method: conn.method, path: conn.request_path, query: conn.query_string, auth: auth, body: body}

    n =
      Agent.get_and_update(__MODULE__, fn state ->
        {state.sent + 1, %{state | calls: [call | state.calls], sent: state.sent + 1}}
      end)

    if auth == "Bearer " <> @api_key do
      route(conn, conn.method, conn.request_path, body, n)
    else
      reply(conn, 401, %{"ErrorCode" => 10, "Message" => "Invalid API key."})
    end
  end

  defp route(conn, "POST", "/v1/email", %{"To" => to}, n) do
    if String.contains?(to, "refused@") do
      reply(conn, 422, %{"ErrorCode" => 400, "Message" => "SECRET-UPSTREAM-DETAIL: the From domain is not verified."})
    else
      reply(conn, 200, accepted(to, n))
    end
  end

  defp route(conn, "POST", "/v1/email/batch", messages, n) when is_list(messages) do
    results =
      for {message, index} <- Enum.with_index(messages) do
        if blank?(message["TextBody"]) and blank?(message["HtmlBody"]) do
          %{"ErrorCode" => 300, "Message" => "Provide a TextBody, an HtmlBody, or both."}
        else
          accepted(message["To"], n * 10 + index)
        end
      end

    reply(conn, 200, results)
  end

  defp route(conn, "GET", "/v1/domains", _body, _n) do
    reply(conn, 200, %{
      "data" => [
        %{"domain" => "example.com", "status" => "verified", "verified_at" => "2026-11-02T10:15:00.000Z", "created_at" => "2026-11-02T10:00:00.000Z"},
        %{"domain" => "mail.example.org", "status" => "pending", "verified_at" => nil, "created_at" => "2026-12-01T08:00:00.000Z"}
      ]
    })
  end

  defp route(conn, "POST", "/v1/contacts", %{"email" => email}, _n),
    do: reply(conn, 201, %{"created" => true, "data" => contact(email, ["newsletter"])})

  defp route(conn, "POST", "/v1/contacts/tags", %{"email" => email, "tag" => tag}, _n),
    do: reply(conn, 200, %{"data" => contact(email, ["newsletter", tag])})

  defp route(conn, "POST", "/v1/contacts/tags/remove", %{"email" => email}, _n),
    do: reply(conn, 200, %{"data" => contact(email, ["newsletter"])})

  defp route(conn, "GET", "/v1/contacts", _body, _n),
    do: reply(conn, 200, %{"data" => [contact("grace@example.org", ["newsletter"])], "total" => 1})

  defp route(conn, "GET", "/v1/lists", _body, _n) do
    reply(conn, 200, %{
      "data" => [
        %{"id" => "0b9a5d1e-7a41-4c0b-8f0e-6c1c3a9b2d10", "name" => "Newsletter", "double_opt_in" => false, "member_count" => 1, "created_at" => "2026-11-02T10:00:00.000Z"}
      ]
    })
  end

  defp route(conn, method, "/v1/agent-mailboxes/" <> rest, _body, _n) do
    case {method, String.split(rest, "/")} do
      {"GET", [_address, "messages", id]} ->
        reply(conn, 200, agent_message(id))

      {"POST", [_address, "messages"]} ->
        reply(conn, 202, %{"message_id" => "<reply-1@example.com>", "thread_key" => "<thread-1@example.com>", "to" => ["grace@example.org"]})

      _ ->
        not_found(conn, method, conn.request_path)
    end
  end

  defp route(conn, method, path, _body, _n), do: not_found(conn, method, path)

  defp not_found(conn, method, path),
    do: reply(conn, 404, %{"error" => %{"code" => "not_found", "message" => "no such route in the mock: #{method} #{path}"}})

  defp blank?(value), do: value in [nil, ""]

  defp accepted(to, n) do
    %{"To" => to, "SubmittedAt" => "2026-12-10T09:30:00.123Z", "MessageID" => "msg-#{n}", "ErrorCode" => 0, "Message" => "OK"}
  end

  defp contact(email, tags) do
    %{
      "id" => "7c0c6f0e-4f0e-4c52-9a43-3f1d9a0f8a11", "email" => email, "name" => "Grace Example", "status" => "subscribed",
      "tags" => tags, "fields" => %{}, "lists" => [],
      "consent" => %{"source" => "api", "at" => "2026-12-10T10:00:00.000Z"},
      "created_at" => "2026-12-10T10:00:00.000Z", "status_changed_at" => "2026-12-10T10:00:00.000Z"
    }
  end

  defp agent_message(id) do
    %{
      "id" => id, "thread_id" => "dGhyZWFkLWV4YW1wbGU", "folder" => "inbox",
      "from" => [%{"name" => "Grace Example", "address" => "grace@example.org"}],
      "to" => [%{"name" => nil, "address" => "walk-3@example.com"}],
      "subject" => "Question about my order", "date" => "2026-12-10T09:31:02.000Z", "received_at" => "2026-12-10T09:31:04.000Z",
      "snippet" => "Where is my order?", "labels" => [], "cc" => [], "text" => "Where is my order?", "html" => nil,
      "links" => [], "attachments" => []
    }
  end

  defp reply(conn, status, body) do
    conn |> Plug.Conn.put_resp_content_type("application/json") |> Plug.Conn.send_resp(status, Jason.encode!(body))
  end
end
