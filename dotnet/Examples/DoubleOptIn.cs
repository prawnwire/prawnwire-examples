using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Examples.Shared;
using Prawnwire;

namespace Examples;

/// <summary>
/// Double opt-in: the app sends its own confirmation link, and adds the person to the newsletter
/// only when they open it.
/// <code>
/// POST /subscribe  {"email": "..."}   sends the confirmation email
/// GET  /confirm?token=...             adds the contact, with a consent statement
/// </code>
/// The link carries a signed token that expires (see <see cref="ConfirmToken"/>), so the app keeps
/// no table of pending sign-ups.
/// </summary>
public static partial class DoubleOptIn
{
    [GeneratedRegex(@"^[a-z0-9._%+\-]+@[a-z0-9\-]+(\.[a-z0-9\-]+)+$")]
    private static partial Regex EmailPattern();

    public static async Task RunAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.UseExampleDefaults();

        var client = Env.Client();
        var from = Env.Require("EMAIL_FROM");
        var tokens = new ConfirmToken(Encoding.UTF8.GetBytes(Env.Require("CONFIRM_SECRET")));
        var ttl = TimeSpan.FromSeconds(long.Parse(Env.Get("CONFIRM_TTL_SECONDS", "3600")));

        var app = builder.Build();
        var baseUrl = Environment.GetEnvironmentVariable("APP_URL")?.TrimEnd('/');
        // Without APP_URL, link to this server on the port it got.
        app.Lifetime.ApplicationStarted.Register(() => baseUrl ??= $"http://localhost:{app.BoundPort()}");

        app.MapPost("/subscribe", async (HttpRequest request, CancellationToken cancellationToken) =>
        {
            var body = await MailService.ReadBodyAsync(request.Body, cancellationToken);
            if (body is null)
            {
                return Results.Json(new { error = "the body is too large" }, statusCode: 413);
            }

            string email;
            try
            {
                using var doc = JsonDocument.Parse(body);
                email = (doc.RootElement.TryGetProperty("email", out var value) && value.ValueKind == JsonValueKind.String
                    ? value.GetString()!
                    : "").Trim().ToLowerInvariant();
            }
            catch (JsonException)
            {
                return Results.Json(new { error = "send a JSON object with an email" }, statusCode: 400);
            }
            if (email.Length > 254 || !EmailPattern().IsMatch(email))
            {
                return Results.Json(new { error = "email must be one email address" }, statusCode: 400);
            }

            var link = $"{baseUrl}/confirm?token={tokens.Create(email, DateTimeOffset.UtcNow + ttl)}";
            var minutes = (int)ttl.TotalMinutes;
            try
            {
                await client.Emails.SendAsync(new SendEmailRequest
                {
                    From = from,
                    To = email,
                    Subject = "Confirm your subscription",
                    Text = $"Open this link to confirm your subscription (it works for {minutes} minutes):\n\n{link}\n\nIf you did not ask for this, ignore this email.",
                    Html = $"<p>Open this link to confirm your subscription (it works for {minutes} minutes):</p><p><a href=\"{link}\">Confirm my subscription</a></p><p>If you did not ask for this, ignore this email.</p>",
                }, cancellationToken);
            }
            catch (PrawnwireException ex)
            {
                Console.Error.WriteLine($"confirmation email failed: status={ex.Status} code={ex.Code}");
                return Results.Json(new { error = "the confirmation email could not be sent" }, statusCode: 502);
            }
            // The same answer whoever the address belongs to.
            return Results.Json(new { status = "check your inbox" }, statusCode: 202);
        });

        app.MapGet("/confirm", async (string? token, CancellationToken cancellationToken) =>
        {
            var email = tokens.Verify(token, DateTimeOffset.UtcNow);
            if (email is null)
            {
                return Results.Json(new { error = "this link is not valid or has expired" }, statusCode: 400);
            }

            try
            {
                await client.Contacts.UpsertAsync(new UpsertContactRequest
                {
                    Email = email,
                    Tags = ["newsletter"],
                    // The record of consent: who agreed, how, and when.
                    ConsentStatement = $"Confirmed by email link (double opt-in) on {DateTimeOffset.UtcNow:O}",
                }, cancellationToken);
            }
            catch (PrawnwireException ex)
            {
                Console.Error.WriteLine($"adding the contact failed: status={ex.Status} code={ex.Code}");
                return Results.Json(new { error = "we could not complete your subscription, try the link again later" }, statusCode: 502);
            }
            return Results.Text("You are subscribed. Thank you!\n");
        });

        app.AnnounceListening();
        await app.RunAsync();
    }
}
