using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Prawnwire;

namespace Examples.Shared;

/// <summary>
/// What the minimal API and the MVC app share: a send route and a webhook route. The apps only add
/// their web framework and hand over the raw request body; validation, the SDK calls, the signature
/// check and what a caller may see live here.
/// </summary>
/// <param name="sender">The sender: an address on one of your verified domains.</param>
/// <param name="webhookSecret">
/// The whsec_ secret of the webhook endpoint. It must not be empty: an empty secret would accept
/// signatures anyone can make.
/// </param>
public sealed partial class MailService(PrawnwireClient client, string sender, string webhookSecret)
{
    /// <summary>The most bytes a route reads from a request body.</summary>
    public const int MaxBody = 1 << 20;

    /// <summary>What to answer: an HTTP status and a JSON document.</summary>
    public sealed record Outcome(int Status, string Json);

    private const string Shape = "the body must be one JSON object with to, subject and text";
    private static readonly HashSet<string> SendFields = ["to", "subject", "text"];

    [GeneratedRegex(@"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(\.[A-Za-z0-9\-]+)+$")]
    private static partial Regex EmailPattern();

    private readonly string _webhookSecret = string.IsNullOrWhiteSpace(webhookSecret)
        ? throw new ArgumentException("the webhook secret must not be empty", nameof(webhookSecret))
        : webhookSecret;

    /// <summary>Reads a request body, up to <see cref="MaxBody"/> bytes. Null when it is longer.</summary>
    public static async Task<byte[]?> ReadBodyAsync(Stream body, CancellationToken cancellationToken)
    {
        using var buffer = new MemoryStream();
        var chunk = new byte[8192];
        int read;
        while ((read = await body.ReadAsync(chunk, cancellationToken)) > 0)
        {
            if (buffer.Length + read > MaxBody)
            {
                return null;
            }
            buffer.Write(chunk, 0, read);
        }
        return buffer.ToArray();
    }

    public static Outcome TooLarge() => Error(413, "the body is too large");

    /// <summary>POST /send. <paramref name="body"/> is the raw request body.</summary>
    public async Task<Outcome> SendAsync(byte[] body, CancellationToken cancellationToken)
    {
        string? to, subject, text;
        try
        {
            using var doc = JsonDocument.Parse(body);
            if (doc.RootElement.ValueKind != JsonValueKind.Object ||
                doc.RootElement.EnumerateObject().Any(property => !SendFields.Contains(property.Name)))
            {
                return Error(400, Shape);
            }
            to = Text(doc.RootElement, "to")?.Trim();
            subject = Text(doc.RootElement, "subject");
            text = Text(doc.RootElement, "text");
        }
        catch (JsonException)
        {
            return Error(400, Shape);
        }

        if (to is null || to.Length > 254 || !EmailPattern().IsMatch(to))
        {
            return Error(400, "to must be one email address");
        }
        if (subject is null || subject.Length == 0 || subject.EnumerateRunes().Count() > 200 || subject.Any(char.IsControl))
        {
            return Error(400, "subject must be 1 to 200 characters on one line");
        }
        if (text is null || text.Length == 0 || Encoding.UTF8.GetByteCount(text) > 10000)
        {
            return Error(400, "text must be 1 to 10000 bytes");
        }

        try
        {
            var sent = await client.Emails.SendAsync(
                new SendEmailRequest { From = sender, To = to, Subject = subject, Text = text }, cancellationToken);
            return new Outcome(200, new JsonObject { ["messageId"] = sent.MessageId }.ToJsonString());
        }
        catch (PrawnwireException ex)
        {
            // The detail goes to our log, never to the caller: it can name recipients or domains.
            // The status and code are enough to look it up.
            Console.Error.WriteLine($"send refused: status={ex.Status} code={ex.Code}");
            return Error(502, "the email could not be sent");
        }
    }

    /// <summary>
    /// POST /webhook. <paramref name="body"/> must be the raw bytes of the request, not a parsed and
    /// re-serialised document; <paramref name="signature"/> is the Prawnwire-Signature header.
    /// </summary>
    public Outcome Webhook(byte[] body, string? signature)
    {
        if (!PrawnwireWebhook.VerifySignature(body, signature, _webhookSecret))
        {
            return Error(401, "invalid signature");
        }

        JsonNode? evt;
        try
        {
            evt = JsonNode.Parse(body);
        }
        catch (JsonException)
        {
            return Error(400, "the body is not a webhook event");
        }
        if (evt is not JsonObject)
        {
            return Error(400, "the body is not a webhook event");
        }

        var id = (string?)evt["id"];
        var type = (string?)evt["type"];
        if (type == "agent.message.received")
        {
            var detail = evt["data"]?["detail"];
            Console.Error.WriteLine($"event {id}: mail arrived in {(string?)detail?["mailbox"]} (message {(string?)detail?["messageId"]})");
        }
        else
        {
            Console.Error.WriteLine($"event {id}: {type} ignored");
        }
        return new Outcome(200, """{"received":true}""");
    }

    private static string? Text(JsonElement root, string name) =>
        root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static Outcome Error(int status, string message) =>
        new(status, new JsonObject { ["error"] = message }.ToJsonString());
}
