# Basic send: one message with a text and an HTML body.
#
#   mix run examples/basic_send.exs
alias Examples.Env

sent =
  Env.client()
  |> Prawnwire.Emails.send(%{
    from: Env.fetch!("EMAIL_FROM"),
    to: Env.fetch!("EMAIL_TO"),
    subject: "Hello from Prawnwire",
    text: "Hi, this message was sent with the Prawnwire Elixir client.",
    html: "<p>Hi, this message was sent with the <strong>Prawnwire</strong> Elixir client.</p>",
    tag: "basic-send"
  })
  |> Env.ok!("send")

IO.puts("sent #{sent.message_id} at #{sent.submitted_at}")
