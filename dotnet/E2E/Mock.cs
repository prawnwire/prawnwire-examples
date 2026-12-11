using System.Text;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.Extensions.Logging;

namespace E2E;

/// <summary>One request as the mock saw it. <c>Path</c> is percent-encoded as sent.</summary>
public sealed record Call(string Method, string Path, string Query, string? Auth, JsonNode? Body);

/// <summary>
/// A small stand-in for the Prawnwire API. It records every request it gets and answers the routes
/// the examples use. No network, no real key.
/// </summary>
public sealed class Mock : IAsyncDisposable
{
    public const string ApiKey = "pw_test_e2e_not_a_real_key";

    private readonly WebApplication _app;
    private readonly List<Call> _calls = [];
    private int _sent;

    public string Url { get; private set; } = "";

    private Mock(WebApplication app) => _app = app;

    public static async Task<Mock> StartAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Logging.SetMinimumLevel(LogLevel.Warning);
        var mock = new Mock(builder.Build());
        mock._app.Run(mock.HandleAsync);
        await mock._app.StartAsync();
        var address = mock._app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
        mock.Url = address + "/v1";
        return mock;
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();

    /// <summary>The requests since the last call; forgets them.</summary>
    public List<Call> Take()
    {
        lock (_calls)
        {
            var taken = _calls.ToList();
            _calls.Clear();
            return taken;
        }
    }

    private async Task HandleAsync(HttpContext context)
    {
        using var raw = new MemoryStream();
        await context.Request.Body.CopyToAsync(raw);
        JsonNode? body = null;
        if (raw.Length > 0)
        {
            try
            {
                body = JsonNode.Parse(raw.ToArray());
            }
            catch (System.Text.Json.JsonException)
            {
            }
        }

        // The target as it was sent on the wire, percent-encoding and all.
        var target = context.Features.Get<IHttpRequestFeature>()!.RawTarget;
        var split = target.IndexOf('?');
        var path = split < 0 ? target : target[..split];
        var query = split < 0 ? "" : target[(split + 1)..];
        var method = context.Request.Method;
        var auth = context.Request.Headers.Authorization.ToString();
        int n;
        lock (_calls)
        {
            _calls.Add(new Call(method, path, query, auth, body));
            n = ++_sent;
        }

        if (auth != "Bearer " + ApiKey)
        {
            await Reply(context, 401, """{"ErrorCode":10,"Message":"Invalid API key."}""");
            return;
        }

        var fields = body as JsonObject;
        var to = (string?)fields?["To"] ?? "";
        var email = (string?)fields?["email"] ?? "";
        var segments = path.Split('/');
        switch ($"{method} {path}")
        {
            case "POST /v1/email" when to.Contains("refused@"):
                await Reply(context, 422, """{"ErrorCode":400,"Message":"SECRET-UPSTREAM-DETAIL: the From domain is not verified."}""");
                break;
            case "POST /v1/email":
                await Reply(context, 200, Accepted(to, n));
                break;
            case "POST /v1/email/batch":
                var results = new List<string>();
                var i = 0;
                foreach (var item in body?.AsArray() ?? [])
                {
                    var hasBody = !string.IsNullOrEmpty((string?)item?["TextBody"]) || !string.IsNullOrEmpty((string?)item?["HtmlBody"]);
                    results.Add(hasBody
                        ? Accepted((string?)item?["To"] ?? "", n * 10 + i)
                        : """{"ErrorCode":300,"Message":"Provide a TextBody, an HtmlBody, or both."}""");
                    i++;
                }
                await Reply(context, 200, "[" + string.Join(",", results) + "]");
                break;
            case "GET /v1/domains":
                await Reply(context, 200, """
                    {"data":[
                      {"domain":"example.com","status":"verified","verified_at":"2026-11-02T10:15:00.000Z","created_at":"2026-11-02T10:00:00.000Z"},
                      {"domain":"mail.example.org","status":"pending","verified_at":null,"created_at":"2026-12-01T08:00:00.000Z"}]}
                    """);
                break;
            case "POST /v1/contacts":
                await Reply(context, 201, $$"""{"created":true,"data":{{Contact(email, "newsletter")}} }""");
                break;
            case "POST /v1/contacts/tags":
                await Reply(context, 200, $$"""{"data":{{Contact(email, "newsletter", (string?)fields?["tag"] ?? "")}} }""");
                break;
            case "POST /v1/contacts/tags/remove":
                await Reply(context, 200, $$"""{"data":{{Contact(email, "newsletter")}} }""");
                break;
            case "GET /v1/contacts":
                await Reply(context, 200, $$"""{"data":[{{Contact("grace@example.org", "newsletter")}}],"total":1}""");
                break;
            case "GET /v1/lists":
                await Reply(context, 200, """{"data":[{"id":"0b9a5d1e-7a41-4c0b-8f0e-6c1c3a9b2d10","name":"Newsletter","double_opt_in":false,"member_count":1,"created_at":"2026-11-02T10:00:00.000Z"}]}""");
                break;
            default:
                // /v1/agent-mailboxes/{address}/messages[/{id}]
                if (segments is ["", "v1", "agent-mailboxes", _, "messages", var id] && method == "GET")
                {
                    await Reply(context, 200, AgentMessage(id));
                }
                else if (segments is ["", "v1", "agent-mailboxes", _, "messages"] && method == "POST")
                {
                    await Reply(context, 202, """{"message_id":"<reply-1@example.com>","thread_key":"<thread-1@example.com>","to":["grace@example.org"]}""");
                }
                else
                {
                    await Reply(context, 404, $$"""{"error":{"code":"not_found","message":"no such route in the mock: {{method}} {{path}}"} }""");
                }
                break;
        }
    }

    private static string Accepted(string to, int n) =>
        $$"""{"To":"{{to}}","SubmittedAt":"2026-12-10T09:30:00.123Z","MessageID":"msg-{{n}}","ErrorCode":0,"Message":"OK"}""";

    private static string Contact(string email, params string[] tags) =>
        $$"""
        {"id":"7c0c6f0e-4f0e-4c52-9a43-3f1d9a0f8a11","email":"{{email}}","name":"Grace Example","status":"subscribed",
         "tags":[{{string.Join(",", tags.Select(t => $"\"{t}\""))}}],"fields":{},"lists":[],
         "consent":{"source":"api","at":"2026-12-10T10:00:00.000Z"},
         "created_at":"2026-12-10T10:00:00.000Z","status_changed_at":"2026-12-10T10:00:00.000Z"}
        """;

    private static string AgentMessage(string id) =>
        $$"""
        {"id":"{{id}}","thread_id":"dGhyZWFkLWV4YW1wbGU","folder":"inbox",
         "from":[{"name":"Grace Example","address":"grace@example.org"}],
         "to":[{"name":null,"address":"walk-3@example.com"}],
         "subject":"Question about my order","date":"2026-12-10T09:31:02.000Z","received_at":"2026-12-10T09:31:04.000Z",
         "snippet":"Where is my order?","labels":[],"cc":[],"text":"Where is my order?","html":null,"links":[],"attachments":[]}
        """;

    private static async Task Reply(HttpContext context, int status, string json)
    {
        context.Response.StatusCode = status;
        context.Response.ContentType = "application/json";
        await context.Response.WriteAsync(json, Encoding.UTF8);
    }
}
