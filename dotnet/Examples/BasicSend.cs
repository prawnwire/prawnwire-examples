using Examples.Shared;
using Prawnwire;

namespace Examples;

/// <summary>Basic send: one message with a text and an HTML body.</summary>
public static class BasicSend
{
    public static async Task RunAsync()
    {
        var client = Env.Client();

        var sent = await client.Emails.SendAsync(new SendEmailRequest
        {
            From = Env.Require("EMAIL_FROM"),
            To = Env.Require("EMAIL_TO"),
            Subject = "Hello from Prawnwire",
            Text = "Hi, this message was sent with the Prawnwire .NET client.",
            Html = "<p>Hi, this message was sent with the <strong>Prawnwire</strong> .NET client.</p>",
            Tag = "basic-send",
        });

        Console.WriteLine($"sent {sent.MessageId} at {sent.SubmittedAt}");
    }
}
