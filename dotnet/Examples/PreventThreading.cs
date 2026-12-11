using Examples.Shared;
using Prawnwire;

namespace Examples;

/// <summary>
/// Prevent threading: mail apps such as Gmail group messages with the same subject into one
/// conversation. For messages that should each stand alone (alerts, receipts), give every message
/// a header whose value is unique.
/// </summary>
public static class PreventThreading
{
    public static async Task RunAsync()
    {
        var client = Env.Client();

        // Two messages with the same subject. Without the header Gmail shows them as one
        // conversation.
        for (var i = 1; i <= 2; i++)
        {
            var sent = await client.Emails.SendAsync(new SendEmailRequest
            {
                From = Env.Require("EMAIL_FROM"),
                To = Env.Require("EMAIL_TO"),
                Subject = "Your build finished",
                Text = $"Build {i} passed.",
                Headers = new EmailHeaders { { "X-Entity-Ref-ID", Guid.NewGuid().ToString() } },
            });
            Console.WriteLine($"sent {sent.MessageId}");
        }
    }
}
