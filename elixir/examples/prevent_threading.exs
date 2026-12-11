# Prevent threading: mail apps such as Gmail group messages with the same subject into
# one conversation. For messages that should each stand alone (alerts, receipts), give
# every message a header whose value is unique.
#
#   mix run examples/prevent_threading.exs
alias Examples.Env

client = Env.client()

# Two messages with the same subject. Without the header Gmail shows them as one
# conversation.
for build <- 1..2 do
  sent =
    client
    |> Prawnwire.Emails.send(%{
      from: Env.fetch!("EMAIL_FROM"),
      to: Env.fetch!("EMAIL_TO"),
      subject: "Your build finished",
      text: "Build #{build} passed.",
      headers: [{"X-Entity-Ref-ID", Base.encode16(:crypto.strong_rand_bytes(16), case: :lower)}]
    })
    |> Env.ok!("send")

  IO.puts("sent #{sent.message_id}")
end
