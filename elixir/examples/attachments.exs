# Attachments: a file from bytes, and a file whose content is already base64.
#
#   mix run examples/attachments.exs
alias Examples.Env

# Raw bytes in :data: the client base64 encodes them. Read them from a file with
# File.read!/1 in your own code.
report = "month,signups\n2026-10,120\n2026-11,168\n"

# Content that is already base64 text goes in :content and is sent unchanged.
notes = Base.encode64("Notes\n- Numbers are final.\n")

sent =
  Env.client()
  |> Prawnwire.Emails.send(%{
    from: Env.fetch!("EMAIL_FROM"),
    to: Env.fetch!("EMAIL_TO"),
    subject: "Your monthly report",
    text: "The report is attached.",
    attachments: [
      %{filename: "report.csv", content_type: "text/csv", data: report},
      %{filename: "notes.txt", content_type: "text/plain", content: notes}
    ]
  })
  |> Env.ok!("send")

IO.puts("sent #{sent.message_id}")
