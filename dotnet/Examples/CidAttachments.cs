using Examples.Shared;
using Prawnwire;

namespace Examples;

/// <summary>Inline images: an attachment with a content id that the HTML shows with a cid: link.</summary>
public static class CidAttachments
{
    // A 1x1 PNG, base64 encoded, so the example needs no image file.
    private const string LogoPng =
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

    public static async Task RunAsync()
    {
        var client = Env.Client();

        var sent = await client.Emails.SendAsync(new SendEmailRequest
        {
            From = Env.Require("EMAIL_FROM"),
            To = Env.Require("EMAIL_TO"),
            Subject = "A message with an inline image",
            Text = "This message has an inline image. Open it in an HTML capable mail app.",
            // src="cid:logo" points at the attachment whose content id is "logo".
            Html = "<p>Hello!</p><p><img src=\"cid:logo\" alt=\"Logo\" width=\"64\" height=\"64\"></p>",
            Attachments =
            [
                new EmailAttachment { Filename = "logo.png", Content = LogoPng, ContentType = "image/png", ContentId = "logo" },
            ],
        });

        Console.WriteLine($"sent {sent.MessageId}");
    }
}
