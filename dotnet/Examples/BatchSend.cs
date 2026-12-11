using Examples.Shared;
using Prawnwire;

namespace Examples;

/// <summary>
/// Batch send: several messages in one request, and what to do when the API accepts some and
/// refuses others.
/// </summary>
public static class BatchSend
{
    public static async Task RunAsync()
    {
        var client = Env.Client();
        var from = Env.Require("EMAIL_FROM");
        var to = Env.Require("EMAIL_TO");

        List<SendEmailRequest> messages =
        [
            new() { From = from, To = to, Subject = "Batch message 1", Text = "The first message." },
            // No body: the API refuses this one, so you can see a refusal.
            new() { From = from, To = to, Subject = "Batch message 2 (refused on purpose)" },
            new() { From = from, To = to, Subject = "Batch message 3", Text = "The third message." },
        ];

        // An exception here means the whole request failed (bad key, network, more than 500
        // messages). A refused message is not an exception: it is a result.
        var results = await client.Emails.SendBatchAsync(messages);

        // Results come back in the order the messages were sent.
        var refused = new List<SendEmailRequest>();
        for (var i = 0; i < results.Count; i++)
        {
            var result = results[i];
            if (result.Ok)
            {
                Console.WriteLine($"message {i + 1} accepted: {result.MessageId}");
            }
            else
            {
                Console.WriteLine($"message {i + 1} refused: code {result.ErrorCode}, {result.Message}");
                refused.Add(messages[i]);
            }
        }

        // The accepted messages are already on their way and are not undone. Fix or drop the
        // refused ones; do not send the whole batch again, or the accepted ones go out twice.
        Console.WriteLine($"{results.Count - refused.Count} accepted, {refused.Count} refused");
    }
}
