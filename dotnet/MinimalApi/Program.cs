using System.Text;
using Examples.Shared;

// An ASP.NET Core minimal API with a send route and a webhook route.
//
//   POST /send     {"to": "...", "subject": "...", "text": "..."}
//   POST /webhook  signed Prawnwire events; a bad signature gets a 401
//
// Configuration comes from the environment: PRAWNWIRE_API_KEY, EMAIL_FROM,
// PRAWNWIRE_WEBHOOK_SECRET, and optionally PRAWNWIRE_BASE_URL and PORT.
var builder = WebApplication.CreateBuilder(args);
builder.UseExampleDefaults();
builder.AddMailService();
var app = builder.Build();

app.MapPost("/send", async (HttpRequest request, MailService mail, CancellationToken cancellationToken) =>
{
    var body = await MailService.ReadBodyAsync(request.Body, cancellationToken);
    return Reply(body is null ? MailService.TooLarge() : await mail.SendAsync(body, cancellationToken));
});

app.MapPost("/webhook", async (HttpRequest request, MailService mail, CancellationToken cancellationToken) =>
{
    // The raw bytes: the signature is checked against them, not against a re-encoded document.
    // Do not take the body as a bound parameter here.
    var body = await MailService.ReadBodyAsync(request.Body, cancellationToken);
    return Reply(body is null
        ? MailService.TooLarge()
        : mail.Webhook(body, request.Headers[Prawnwire.PrawnwireWebhook.SignatureHeader]));
});

app.AnnounceListening();
app.Run();

static IResult Reply(MailService.Outcome outcome) =>
    Results.Text(outcome.Json, "application/json", Encoding.UTF8, outcome.Status);
