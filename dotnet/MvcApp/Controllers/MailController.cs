using Examples.Shared;
using Microsoft.AspNetCore.Mvc;
using Prawnwire;

namespace MvcApp.Controllers;

/// <summary>
/// <c>POST /send</c> with {"to": "...", "subject": "...", "text": "..."}, and <c>POST /webhook</c>
/// for signed Prawnwire events. Both read the raw request body, so neither takes a bound model.
/// </summary>
[ApiController]
public class MailController(MailService mail) : ControllerBase
{
    [HttpPost("/send")]
    public async Task<IActionResult> Send(CancellationToken cancellationToken)
    {
        var body = await MailService.ReadBodyAsync(Request.Body, cancellationToken);
        return Reply(body is null ? MailService.TooLarge() : await mail.SendAsync(body, cancellationToken));
    }

    /// <summary>A bad signature gets a 401.</summary>
    [HttpPost("/webhook")]
    public async Task<IActionResult> Webhook(CancellationToken cancellationToken)
    {
        // The raw bytes: the signature is checked against them, not against a re-encoded document.
        var body = await MailService.ReadBodyAsync(Request.Body, cancellationToken);
        return Reply(body is null
            ? MailService.TooLarge()
            : mail.Webhook(body, Request.Headers[PrawnwireWebhook.SignatureHeader]));
    }

    private static ContentResult Reply(MailService.Outcome outcome) =>
        new() { Content = outcome.Json, ContentType = "application/json", StatusCode = outcome.Status };
}
