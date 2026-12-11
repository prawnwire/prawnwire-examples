# Batch send: several messages in one request, and what to do when the API accepts
# some and refuses others.
#
#   mix run examples/batch_send.exs
alias Examples.Env

from = Env.fetch!("EMAIL_FROM")
to = Env.fetch!("EMAIL_TO")

messages = [
  %{from: from, to: to, subject: "Batch message 1", text: "The first message."},
  # No body: the API refuses this one, so you can see a refusal.
  %{from: from, to: to, subject: "Batch message 2 (refused on purpose)"},
  %{from: from, to: to, subject: "Batch message 3", text: "The third message."}
]

# An {:error, _} here means the whole request failed (bad key, network, more than 500
# messages). A refused message is not an error: it is a result.
results = Env.client() |> Prawnwire.Emails.send_batch(messages) |> Env.ok!("send batch")

# Results come back in the order the messages were sent.
refused =
  for {{message, result}, index} <- Enum.with_index(Enum.zip(messages, results), 1),
      not result.ok do
    IO.puts("message #{index} refused: code #{result.error_code}, #{result.message}")
    message
  end

for {result, index} <- Enum.with_index(results, 1), result.ok do
  IO.puts("message #{index} accepted: #{result.message_id}")
end

# The accepted messages are already on their way and are not undone. Fix or drop the
# refused ones; do not send the whole batch again, or the accepted ones go out twice.
IO.puts("#{length(results) - length(refused)} accepted, #{length(refused)} refused")
