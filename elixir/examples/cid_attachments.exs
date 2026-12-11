# Inline images: an attachment with a content id that the HTML shows with a cid: link.
#
#   mix run examples/cid_attachments.exs
alias Examples.Env

# A 1x1 PNG, base64 encoded, so the example needs no image file.
logo_png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="

sent =
  Env.client()
  |> Prawnwire.Emails.send(%{
    from: Env.fetch!("EMAIL_FROM"),
    to: Env.fetch!("EMAIL_TO"),
    subject: "A message with an inline image",
    text: "This message has an inline image. Open it in an HTML capable mail app.",
    # src="cid:logo" points at the attachment whose content id is "logo".
    html: ~s(<p>Hello!</p><p><img src="cid:logo" alt="Logo" width="64" height="64"></p>),
    attachments: [
      %{filename: "logo.png", content_type: "image/png", content_id: "logo", content: logo_png}
    ]
  })
  |> Env.ok!("send")

IO.puts("sent #{sent.message_id}")
