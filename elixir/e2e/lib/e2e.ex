defmodule E2E do
  @moduledoc """
  Runs every example and every app route against the mock API in `E2E.Mock` and checks that
  each request was the expected one. `run/1` takes the directory of the project (test.sh
  prepares it) and returns the exit code.
  """
  alias E2E.{Mock, Report}

  @secret "whsec_e2e_test_secret_0123456789abcdef"
  @from "Ada <ada@example.com>"
  @to "grace@example.org"
  @message_id "aW5ib3g6MTc2NDQ5ODAwMDoxMjM"
  @mailbox "/v1/agent-mailboxes/walk-3%40example.com"
  @link ~r{https?://[^\s"<>]+(/confirm\?token=[A-Za-z0-9_.\-]+)}

  def run(root) do
    {:ok, _} = Application.ensure_all_started(:req)
    {:ok, _} = Report.start()
    ctx = %{root: root, mock_url: Mock.start()}

    try do
      basic_send(ctx)
      batch_send(ctx)
      attachments(ctx)
      cid_attachments(ctx)
      domains(ctx)
      prevent_threading(ctx)
      newsletter_contacts(ctx)
      double_opt_in(ctx)
      inbound(ctx)
      phoenix_app(ctx)
    after
      Report.stop_all()
    end

    Report.finish()
  end

  # ---- the examples ----

  defp basic_send(ctx) do
    run_once(ctx, "basic_send")

    expect("basic_send", [
      want("POST", "/v1/email", fn b ->
        problem([eq(b, "From", @from), eq(b, "To", @to), non_empty(b, "Subject"), non_empty(b, "TextBody"), non_empty(b, "HtmlBody")])
      end)
    ])
  end

  defp batch_send(ctx) do
    out = run_once(ctx, "batch_send")

    expect("batch_send", [
      want("POST", "/v1/email/batch", fn
        [first, second, third] ->
          problem([non_empty(first, "TextBody"), eq(second, "TextBody", nil), non_empty(third, "TextBody")])

        other ->
          "want 3 messages, got #{inspect(other)}"
      end)
    ])

    Report.check(
      "batch_send reports the refusal",
      String.contains?(out, "message 2 refused: code 300") and String.contains?(out, "2 accepted, 1 refused"),
      out
    )
  end

  defp attachments(ctx) do
    run_once(ctx, "attachments")

    expect("attachments", [
      want("POST", "/v1/email", fn b ->
        case get(b, "Attachments") do
          [report, notes] ->
            problem([
              eq(report, "Name", "report.csv"),
              decoded(report, "Content", "month,signups\n2026-10,120\n2026-11,168\n"),
              eq(report, "ContentType", "text/csv"),
              eq(notes, "Name", "notes.txt"),
              decoded(notes, "Content", "Notes\n- Numbers are final.\n")
            ])

          other ->
            "want 2 attachments, got #{inspect(other)}"
        end
      end)
    ])
  end

  defp cid_attachments(ctx) do
    run_once(ctx, "cid_attachments")

    expect("cid_attachments", [
      want("POST", "/v1/email", fn b ->
        case get(b, "Attachments") do
          [logo] ->
            problem([
              eq(logo, "ContentID", "logo"),
              eq(logo, "ContentType", "image/png"),
              non_empty(logo, "Content"),
              when_bad(not String.contains?(get(b, "HtmlBody") || "", ~s(src="cid:logo")), "HtmlBody does not point at cid:logo")
            ])

          other ->
            "want 1 attachment, got #{inspect(other)}"
        end
      end)
    ])
  end

  defp domains(ctx) do
    out = run_once(ctx, "domains")
    expect("domains", [want("GET", "/v1/domains", fn b -> when_bad(b != nil, "a GET has no body") end)])

    Report.check(
      "domains prints the list",
      String.contains?(out, "example.com: verified") and String.contains?(out, "mail.example.org: pending"),
      out
    )
  end

  defp prevent_threading(ctx) do
    run_once(ctx, "prevent_threading")

    check = fn b ->
      case get(b, "Headers") do
        [%{"Name" => "X-Entity-Ref-ID", "Value" => value}] ->
          Process.put(:seen, [value | Process.get(:seen, [])])
          when_bad(byte_size(value) < 16, "the header value is too short to be unique")

        _ ->
          "want one X-Entity-Ref-ID header"
      end
    end

    expect("prevent_threading", [want("POST", "/v1/email", check), want("POST", "/v1/email", check)])
    seen = Process.get(:seen, [])
    Report.check("prevent_threading uses a different value per message", length(seen) == 2 and length(Enum.uniq(seen)) == 2, inspect(seen))
  end

  defp newsletter_contacts(ctx) do
    run_once(ctx, "newsletter_contacts")

    expect("newsletter_contacts", [
      want("POST", "/v1/contacts", fn b -> problem([eq(b, "email", @to), non_empty(b, "consent_statement"), eq(b, "name", "Grace Example")]) end),
      want("POST", "/v1/contacts/tags", fn b -> problem([eq(b, "email", @to), eq(b, "tag", "vip")]) end),
      want("POST", "/v1/contacts/tags/remove", fn b -> problem([eq(b, "email", @to), eq(b, "tag", "vip")]) end),
      want("GET", "/v1/contacts", nil, "limit=10&tag=newsletter"),
      want("GET", "/v1/lists")
    ])
  end

  # The confirmation link has to work once, and not when it was changed or has expired.
  defp double_opt_in(ctx) do
    if url = start(ctx, "double_opt_in", ctx.root, ["examples/double_opt_in.exs"], %{"CONFIRM_TTL_SECONDS" => "3600"}) do
      {status, _} = post(url <> "/subscribe", ~s({"email":"not an address"}))
      Report.check("double_opt_in refuses a bad address", status == 400, status)
      {status, _} = post(url <> "/subscribe", "not json")
      Report.check("double_opt_in refuses a body that is not JSON", status == 400, status)
      expect("double_opt_in bad input sends nothing", [])

      {status, _} = post(url <> "/subscribe", Jason.encode!(%{email: @to}))
      Report.check("double_opt_in accepts a sign-up", status == 202, status)

      expect("double_opt_in sends the confirmation email", [
        want("POST", "/v1/email", fn b ->
          case Regex.run(@link, get(b, "TextBody") || "") do
            [_, path] ->
              Process.put(:link, path)
              problem([eq(b, "To", @to), eq(b, "From", @from)])

            _ ->
              "no confirmation link in the text body"
          end
        end)
      ])

      if path = Process.get(:link) do
        changed = String.slice(path, 0..-2//1) <> if(String.ends_with?(path, "A"), do: "B", else: "A")
        {status, _} = get_url(url <> changed)
        Report.check("double_opt_in refuses a changed link", status == 400, status)
        {status, _} = get_url(url <> "/confirm")
        Report.check("double_opt_in refuses a missing token", status == 400, status)
        expect("double_opt_in adds nobody for a bad link", [])

        {status, _} = get_url(url <> path)
        Report.check("double_opt_in confirms with the real link", status == 200, status)

        expect("double_opt_in adds the contact", [
          want("POST", "/v1/contacts", fn b ->
            problem([
              eq(b, "email", @to),
              when_bad(not String.contains?(get(b, "consent_statement") || "", "double opt-in"), "the consent statement does not say how consent was given")
            ])
          end)
        ])
      end

      # A server whose links are already expired when they are issued.
      if expired = start(ctx, "double_opt_in (expiring)", ctx.root, ["examples/double_opt_in.exs"], %{"CONFIRM_TTL_SECONDS" => "-60"}) do
        Process.delete(:link)
        post(expired <> "/subscribe", Jason.encode!(%{email: @to}))

        expect("double_opt_in (expiring) sends the email", [
          want("POST", "/v1/email", fn b ->
            with [_, path] <- Regex.run(@link, get(b, "TextBody") || ""), do: Process.put(:link, path)
            ""
          end)
        ])

        path = Process.get(:link)
        {status, _} = if path, do: get_url(expired <> path), else: {0, ""}
        Report.check("double_opt_in refuses an expired link", path != nil and status == 400, status)
        expect("double_opt_in adds nobody for an expired link", [])
      end
    end
  end

  defp inbound(ctx) do
    if url = start(ctx, "inbound", ctx.root, ["examples/inbound.exs"], %{"PRAWNWIRE_WEBHOOK_SECRET" => @secret}) do
      body = event_body("agent.message.received")

      {status, _} = webhook(url, body, signature(body, System.os_time(:second)))
      Report.check("inbound accepts a good signature", status == 200, status)

      expect("inbound reads the message and replies in its thread", [
        want("GET", "#{@mailbox}/messages/#{@message_id}"),
        want("POST", "#{@mailbox}/messages", fn b -> problem([eq(b, "reply_to", @message_id), non_empty(b, "text")]) end)
      ])

      bad_signatures("inbound", url, body)

      other = event_body("agent.message.delivered")
      {status, _} = webhook(url, other, signature(other, System.os_time(:second)))
      Report.check("inbound ignores other events", status == 200, status)
      expect("inbound does nothing for other events", [])
    end
  end

  # Sends the deliveries a webhook route has to refuse and checks none reached the API.
  defp bad_signatures(name, url, body) do
    now = System.os_time(:second)

    cases = [
      {"a wrong signature", body, "t=#{now},v1=#{String.duplicate("0", 64)}"},
      {"a body that was changed", String.replace(body, "order", "ordeX"), signature(body, now)},
      {"a stale timestamp", body, signature(body, now - 3600)},
      {"a missing header", body, nil},
      {"a header that is not a signature", body, "garbage"}
    ]

    for {what, case_body, header} <- cases do
      {status, _} = webhook(url, case_body, header)
      Report.check("#{name} refuses #{what}", status == 401, status)
    end

    expect("#{name} does nothing for bad signatures", [])
  end

  # The Phoenix app: the send route and the webhook route.
  defp phoenix_app(ctx) do
    name = "Phoenix app"
    app = Path.join(ctx.root, "phoenix_app")

    if url = start(ctx, name, app, [], %{"PRAWNWIRE_WEBHOOK_SECRET" => @secret}, true) do
      send = fn body -> post(url <> "/send", body) end

      {status, reply} = send.(Jason.encode!(%{to: @to, subject: "Hi", text: "A body"}))
      Report.check("#{name} sends", status == 200 and String.contains?(reply, ~s("messageId")), "#{status} #{reply}")

      expect("#{name} sends one email", [
        want("POST", "/v1/email", fn b ->
          problem([eq(b, "From", @from), eq(b, "To", @to), eq(b, "Subject", "Hi"), eq(b, "TextBody", "A body")])
        end)
      ])

      invalid = [
        {"a bad address", ~s({"to":"nope","subject":"s","text":"t"})},
        {"a display name", ~s({"to":"Grace <grace@example.org>","subject":"s","text":"t"})},
        {"an empty subject", ~s({"to":"grace@example.org","subject":"","text":"t"})},
        {"a subject with a newline", ~s({"to":"grace@example.org","subject":"a\\nBcc: x@example.com","text":"t"})},
        {"an empty text", ~s({"to":"grace@example.org","subject":"s","text":""})},
        {"a field the route ignores", ~s({"to":"grace@example.org","subject":"s","text":"t","bcc":"x@example.com"})},
        {"text that is not JSON", "not json"},
        {"JSON that is not an object", "[]"}
      ]

      for {what, body} <- invalid do
        {status, reply} = send.(body)
        Report.check("#{name} refuses #{what}", status == 400, "#{status} #{reply}")
      end

      {status, _} = send.(~s({"to":"grace@example.org","subject":"s","text":"#{String.duplicate("x", 1_500_000)}"}))
      Report.check("#{name} refuses a huge body", status in [413, :closed], status)
      expect("#{name} sends nothing for invalid input", [])

      {status, reply} = send.(~s({"to":"refused@example.com","subject":"s","text":"t"}))
      Report.check("#{name} answers 502 when the API refuses", status == 502, status)

      Report.check(
        "#{name} does not echo the API's error or the key",
        not (String.contains?(reply, "SECRET-UPSTREAM-DETAIL") or String.contains?(reply, Mock.api_key()) or String.contains?(reply, "ErrorCode")),
        reply
      )

      expect("#{name} made the refused send", [want("POST", "/v1/email")])

      event = event_body("agent.message.received")
      {status, _} = webhook(url, event, signature(event, System.os_time(:second)))
      Report.check("#{name} accepts a good webhook", status == 200, status)
      bad_signatures(name, url, event)
    end
  end

  # ---- running things ----

  defp env(ctx, extra) do
    Map.merge(
      %{
        "PRAWNWIRE_API_KEY" => Mock.api_key(),
        "PRAWNWIRE_BASE_URL" => ctx.mock_url,
        "EMAIL_FROM" => @from,
        "EMAIL_TO" => @to,
        "CONFIRM_SECRET" => "e2e-confirm-secret-not-real",
        "PORT" => "0"
      },
      extra
    )
  end

  # `mix run --no-compile`: test.sh compiled everything, so nothing recompiles under a running server.
  defp spawn_mix(ctx, cd, args, extra, no_halt) do
    args = ["run", "--no-compile", "--no-deps-check"] ++ if(no_halt, do: ["--no-halt"], else: []) ++ args

    port =
      Port.open({:spawn_executable, System.find_executable("mix")}, [
        :binary,
        :exit_status,
        :stderr_to_stdout,
        {:line, 4096},
        {:args, args},
        {:cd, String.to_charlist(cd)},
        {:env, for({k, v} <- env(ctx, extra), do: {String.to_charlist(k), String.to_charlist(v)})}
      ])

    {:os_pid, os_pid} = Port.info(port, :os_pid)
    Report.track(os_pid)
    port
  end

  defp run_once(ctx, example) do
    port = spawn_mix(ctx, ctx.root, ["examples/#{example}.exs"], %{}, false)
    {status, output} = collect(port, [])
    Report.check("#{example} exits 0", status == 0, output)
    output
  end

  defp collect(port, acc) do
    receive do
      {^port, {:data, {_, line}}} -> collect(port, [acc, line, "\n"])
      {^port, {:exit_status, status}} -> {status, IO.iodata_to_binary(acc)}
    after
      120_000 -> {:timeout, IO.iodata_to_binary(acc)}
    end
  end

  # Starts a server and waits until it prints that it is listening. Returns its base URL, or nil.
  defp start(ctx, name, cd, args, extra, no_halt \\ false) do
    wait_listening(spawn_mix(ctx, cd, args, extra, no_halt), name)
  end

  defp wait_listening(port, name) do
    receive do
      {^port, {:data, {_, "listening on :" <> number}}} ->
        Report.check("#{name} starts", true, "")
        "http://127.0.0.1:" <> String.trim(number)

      {^port, {:data, {_, line}}} ->
        Report.log(line)
        wait_listening(port, name)

      {^port, {:exit_status, status}} ->
        Report.check("#{name} starts", false, "it exited with #{status} before it listened")
        nil
    after
      120_000 ->
        Report.check("#{name} starts", false, "it did not listen within 120 seconds")
        nil
    end
  end

  # A server may refuse a huge body and close the connection while the client is still sending it.
  # That comes back as :closed rather than a status.
  defp request(method, url, opts) do
    # One connection per request: a server may close the connection after it refuses one.
    {headers, opts} = Keyword.pop(opts, :headers, [])
    opts = [headers: [{"connection", "close"} | headers]] ++ opts
    response = Req.request!([method: method, url: url, retry: false, decode_body: false, receive_timeout: 15_000] ++ opts)
    {response.status, response.body}
  rescue
    error in Req.TransportError -> {:closed, Exception.message(error)}
  end

  defp get_url(url), do: request(:get, url, [])
  defp post(url, body), do: request(:post, url, body: body, headers: [{"content-type", "application/json"}])

  defp webhook(url, body, header) do
    headers = [{"content-type", "application/json"}] ++ if(header, do: [{"prawnwire-signature", header}], else: [])
    request(:post, url <> "/webhook", body: body, headers: headers)
  end

  # ---- signing, written here on purpose: the test must not borrow the SDK's code ----

  defp signature(body, t) do
    mac = :crypto.mac(:hmac, :sha256, @secret, "#{t}." <> body)
    "t=#{t},v1=" <> Base.encode16(mac, case: :lower)
  end

  defp event_body(type) do
    Jason.encode!(%{
      id: "evt_1842",
      type: type,
      createdAt: "2026-12-10T09:31:04.000Z",
      orgId: "0b7f3c1e-5a2d-4c8e-9f10-6d3e2a1b4c5d",
      data: %{
        contactId: nil,
        ref: nil,
        approximate: false,
        detail: %{mailbox: "walk-3@example.com", messageId: @message_id, folder: "inbox", from: "grace@example.org", subject: "Question about my order"}
      }
    })
  end

  # ---- checking the requests the mock saw ----

  defp want(method, path, check \\ nil, query \\ ""), do: %{method: method, path: path, check: check, query: query}

  # Compares the requests since the last expect with the wanted ones, in order.
  defp expect(name, wants) do
    got = Mock.take()

    if length(got) != length(wants) do
      seen = Enum.map(got, &"#{&1.method} #{&1.path}")
      Report.check("#{name}: request count", false, "want #{length(wants)}, got #{length(got)}: #{inspect(seen)}")
    else
      for {{call, want}, index} <- Enum.with_index(Enum.zip(got, wants), 1) do
        message =
          problem([
            when_bad(call.method != want.method, "method was #{call.method}"),
            when_bad(call.path != want.path, "path was #{call.path}"),
            when_bad(call.query != want.query, "query was #{call.query}"),
            when_bad(call.auth != "Bearer " <> Mock.api_key(), "the key was not sent as a bearer token")
          ])

        message = if message == "" and want.check, do: want.check.(call.body), else: message
        Report.check("#{name}: request #{index} (#{want.method} #{want.path})", message == "", message)
      end
    end

    :ok
  end

  defp get(%{} = map, key), do: Map.get(map, key)
  defp get(_other, _key), do: nil

  defp eq(b, key, want), do: if(get(b, key) == want, do: "", else: "#{key}: want #{inspect(want)}, got #{inspect(get(b, key))}")
  defp non_empty(b, key), do: if(get(b, key) in [nil, ""], do: "#{key} is empty", else: "")

  defp decoded(b, key, want) do
    case Base.decode64(get(b, key) || "") do
      {:ok, ^want} -> ""
      _ -> "#{key} does not decode to the file content"
    end
  end

  defp when_bad(bad?, message), do: if(bad?, do: message, else: "")
  defp problem(messages), do: messages |> Enum.reject(&(&1 == "")) |> Enum.join("; ")
end
