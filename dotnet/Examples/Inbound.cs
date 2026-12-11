using System.Text.Json.Nodes;
using Examples.Shared;
using Prawnwire;

namespace Examples;

/// <summary>
/// Inbound: an agent mailbox that answers its mail.
/// <para>
/// Prawnwire POSTs an agent.message.received event to /webhook when mail arrives in an agent
/// mailbox. The handler checks the signature on the raw body, reads the message by its id, and
/// replies in the same thread.
/// </para>
/// <para>
/// Register the endpoint (once) with <c>client.AgentWebhooks.CreateAsync</c> and keep the secret
/// it returns in PRAWNWIRE_WEBHOOK_SECRET. The key needs the agent_mailboxes scope, and the
/// mailbox must be a kept one (it can send).
/// </para>
/// </summary>
public static class Inbound
{
    public static async Task RunAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.UseExampleDefaults();

        var client = Env.Client();
        var secret = Env.Require("PRAWNWIRE_WEBHOOK_SECRET");
        var app = builder.Build();

        app.MapPost("/webhook", async (HttpRequest request, CancellationToken cancellationToken) =>
        {
            // The signature covers the exact bytes Prawnwire sent, so read the body as bytes and
            // check it before parsing anything.
            var body = await MailService.ReadBodyAsync(request.Body, cancellationToken);
            if (body is null)
            {
                return Results.StatusCode(413);
            }
            if (!PrawnwireWebhook.VerifySignature(body, request.Headers[PrawnwireWebhook.SignatureHeader], secret))
            {
                return Results.StatusCode(401);
            }

            JsonNode? evt;
            try
            {
                evt = JsonNode.Parse(body);
            }
            catch (System.Text.Json.JsonException)
            {
                return Results.StatusCode(400);
            }
            if ((string?)evt?["type"] != "agent.message.received")
            {
                return Results.Ok(); // delivered, bounced and so on: nothing to do here
            }
            var mailbox = (string?)evt["data"]?["detail"]?["mailbox"] ?? "";
            var id = (string?)evt["data"]?["detail"]?["messageId"] ?? "";

            try
            {
                var message = await client.AgentMailboxes.Messages.GetAsync(mailbox, id, cancellationToken);

                // Answer in the same thread. Subject and recipient are filled in from the original message.
                await client.AgentMailboxes.Messages.SendAsync(mailbox, new SendAgentMessageRequest
                {
                    ReplyToMessageId = message.Id,
                    Text = $"Thanks for writing. We got your message \"{message.Subject}\" and will get back to you soon.",
                }, cancellationToken);
            }
            catch (PrawnwireException ex)
            {
                Console.Error.WriteLine($"answering message {id} failed: status={ex.Status} code={ex.Code}");
                // A non-2xx answer makes Prawnwire deliver the event again later.
                return Results.StatusCode(502);
            }
            return Results.Ok();
        });

        app.AnnounceListening();
        await app.RunAsync();
    }
}
