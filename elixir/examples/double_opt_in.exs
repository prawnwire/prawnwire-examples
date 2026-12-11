# Double opt-in: the app sends its own confirmation link, and adds the person to the
# newsletter only when they open it.
#
#   POST /subscribe  {"email": "..."}   sends the confirmation email
#   GET  /confirm?token=...             adds the contact, with a consent statement
#
# The link carries a signed token that expires (see lib/examples/confirm_token.ex), so
# the app keeps no table of pending sign-ups.
#
#   mix run examples/double_opt_in.exs
alias Examples.{ConfirmToken, Env}

defmodule DoubleOptIn do
  use Plug.Router

  @email ~r/\A[a-z0-9._%+\-]+@[a-z0-9\-]+(\.[a-z0-9\-]+)+\z/

  plug :match
  plug :dispatch

  post "/subscribe" do
    with {:ok, body, conn} <- read_body(conn, length: 4096),
         {:ok, %{"email" => email}} when is_binary(email) <- Jason.decode(body),
         email = email |> String.trim() |> String.downcase(),
         true <- String.length(email) <= 254 and Regex.match?(@email, email) do
      send_confirmation(conn, email)
    else
      {:more, _body, conn} -> reply(conn, 413, %{error: "the body is too large"})
      _ -> reply(conn, 400, %{error: "send a JSON object with one email address"})
    end
  end

  get "/confirm" do
    config = :persistent_term.get(__MODULE__)
    conn = fetch_query_params(conn)

    case ConfirmToken.verify(config.secret, conn.query_params["token"], System.os_time(:second)) do
      {:ok, email} -> subscribe(conn, config, email)
      :error -> reply(conn, 400, %{error: "this link is not valid or has expired"})
    end
  end

  match _ do
    reply(conn, 404, %{error: "not found"})
  end

  defp send_confirmation(conn, email) do
    config = :persistent_term.get(__MODULE__)
    token = ConfirmToken.create(config.secret, email, System.os_time(:second) + config.ttl)
    link = "#{config.base_url}/confirm?token=#{token}"
    minutes = div(config.ttl, 60)

    result =
      Prawnwire.Emails.send(config.client, %{
        from: config.from,
        to: email,
        subject: "Confirm your subscription",
        text:
          "Open this link to confirm your subscription (it works for #{minutes} minutes):\n\n#{link}\n\n" <>
            "If you did not ask for this, ignore this email.",
        html:
          ~s|<p>Open this link to confirm your subscription (it works for #{minutes} minutes):</p>| <>
            ~s|<p><a href="#{link}">Confirm my subscription</a></p>| <>
            "<p>If you did not ask for this, ignore this email.</p>"
      })

    case result do
      # The same answer whoever the address belongs to.
      {:ok, _sent} -> reply(conn, 202, %{status: "check your inbox"})
      {:error, error} -> failed(conn, "confirmation email", error, "the confirmation email could not be sent")
    end
  end

  defp subscribe(conn, config, email) do
    result =
      Prawnwire.Contacts.upsert(config.client, %{
        email: email,
        tags: ["newsletter"],
        # The record of consent: who agreed, how, and when.
        consent_statement:
          "Confirmed by email link (double opt-in) on #{DateTime.utc_now() |> DateTime.to_iso8601()}"
      })

    case result do
      {:ok, _result} ->
        conn |> put_resp_content_type("text/plain") |> send_resp(200, "You are subscribed. Thank you!\n")

      {:error, error} ->
        failed(conn, "adding the contact", error, "we could not complete your subscription, try the link again later")
    end
  end

  defp failed(conn, what, %Prawnwire.Error{} = error, message) do
    IO.puts(:stderr, "#{what} failed: status=#{error.status} code=#{inspect(error.code)}")
    reply(conn, 502, %{error: message})
  end

  defp reply(conn, status, body) do
    conn |> put_resp_content_type("application/json") |> send_resp(status, Jason.encode!(body))
  end
end

config = %{
  client: Env.client(),
  from: Env.fetch!("EMAIL_FROM"),
  secret: Env.fetch!("CONFIRM_SECRET"),
  ttl: String.to_integer(Env.get("CONFIRM_TTL_SECONDS", "3600")),
  base_url: nil
}

# Without APP_URL the link points at this server on the port it got.
:persistent_term.put(DoubleOptIn, config)
port = Env.serve(DoubleOptIn)
base_url = Env.get("APP_URL", "http://localhost:#{port}") |> String.trim_trailing("/")
:persistent_term.put(DoubleOptIn, %{config | base_url: base_url})

Process.sleep(:infinity)
