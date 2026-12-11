using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace E2E;

public sealed partial class Harness : IAsyncDisposable
{
    private const string WebhookSecret = "whsec_e2e_test_secret_0123456789abcdef";
    private const string EmailFrom = "Ada <ada@example.com>";
    private const string EmailTo = "grace@example.org";
    private const string MessageId = "aW5ib3g6MTc2NDQ5ODAwMDoxMjM";
    private const string MailboxPath = "/v1/agent-mailboxes/walk-3%40example.com";

    [GeneratedRegex(@"https?://[^\s""<>]+(/confirm\?token=[A-Za-z0-9_.\-]+)")]
    private static partial Regex ConfirmLink();

    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(15) };

    private readonly string _root;
    private readonly Mock _mock;
    private readonly string _workDir = Directory.CreateTempSubdirectory("prawnwire-e2e-").FullName;
    private readonly List<Process> _processes = [];
    private readonly List<string> _failures = [];
    private readonly StringBuilder _logs = new();
    private int _checks;

    public Harness(string root, Mock mock)
    {
        _root = root;
        _mock = mock;
    }

    public async Task<int> RunAsync()
    {
        await BasicSend();
        await BatchSend();
        await Attachments();
        await CidAttachments();
        await Domains();
        await PreventThreading();
        await NewsletterContacts();
        await DoubleOptIn();
        await Inbound();
        await App("minimal API", "MinimalApi");
        await App("MVC app", "MvcApp");

        if (_failures.Count > 0)
        {
            Console.WriteLine($"\nserver logs:\n{_logs}");
            Console.WriteLine($"e2e: FAILED, {_failures.Count} of {_checks} checks");
            foreach (var failure in _failures)
            {
                Console.WriteLine($"  - {failure}");
            }
            return 1;
        }
        Console.WriteLine($"e2e: all {_checks} checks passed");
        return 0;
    }

    public ValueTask DisposeAsync()
    {
        foreach (var process in _processes)
        {
            try
            {
                process.Kill(entireProcessTree: true);
                process.WaitForExit();
            }
            catch (InvalidOperationException)
            {
                // already gone
            }
        }
        Directory.Delete(_workDir, recursive: true);
        return ValueTask.CompletedTask;
    }

    // ---- the examples ----

    private async Task BasicSend()
    {
        await RunOnce("basic-send");
        Expect("basic-send", Want("POST", "/v1/email", b => Problem(
            Eq(b, "From", EmailFrom), Eq(b, "To", EmailTo), NonEmpty(b, "Subject"), NonEmpty(b, "TextBody"), NonEmpty(b, "HtmlBody"))));
    }

    private async Task BatchSend()
    {
        var output = await RunOnce("batch-send");
        Expect("batch-send", Want("POST", "/v1/email/batch", b =>
        {
            var list = b as JsonArray;
            return list is { Count: 3 }
                ? Problem(NonEmpty(list[0], "TextBody"), Eq(list[1], "TextBody", null), NonEmpty(list[2], "TextBody"))
                : $"want 3 messages, got {list?.Count}";
        }));
        Assert("batch-send reports the refusal",
            output.Contains("message 2 refused: code 300") && output.Contains("2 accepted, 1 refused"), output);
    }

    private async Task Attachments()
    {
        await RunOnce("attachments");
        Expect("attachments", Want("POST", "/v1/email", b =>
        {
            var list = b?["Attachments"] as JsonArray;
            return list is { Count: 2 }
                ? Problem(
                    Eq(list[0], "Name", "report.csv"), Decoded(list[0], "Content", "month,signups\n2026-10,120\n2026-11,168\n"),
                    Eq(list[0], "ContentType", "text/csv"),
                    Eq(list[1], "Name", "notes.txt"), Decoded(list[1], "Content", "Notes\n- Numbers are final.\n"))
                : $"want 2 attachments, got {list?.Count}";
        }));
    }

    private async Task CidAttachments()
    {
        await RunOnce("cid-attachments");
        Expect("cid-attachments", Want("POST", "/v1/email", b =>
        {
            var list = b?["Attachments"] as JsonArray;
            return list is { Count: 1 }
                ? Problem(Eq(list[0], "ContentID", "logo"), Eq(list[0], "ContentType", "image/png"), NonEmpty(list[0], "Content"),
                    When(!((string?)b?["HtmlBody"] ?? "").Contains("src=\"cid:logo\""), "HtmlBody does not point at cid:logo"))
                : $"want 1 attachment, got {list?.Count}";
        }));
    }

    private async Task Domains()
    {
        var output = await RunOnce("domains");
        Expect("domains", Want("GET", "/v1/domains", b => When(b is not null, "a GET has no body")));
        Assert("domains prints the list",
            output.Contains("example.com: verified") && output.Contains("mail.example.org: pending"), output);
    }

    private async Task PreventThreading()
    {
        await RunOnce("prevent-threading");
        var seen = new List<string>();
        string Check(JsonNode? b)
        {
            var headers = b?["Headers"] as JsonArray;
            if (headers is not { Count: 1 } || (string?)headers[0]?["Name"] != "X-Entity-Ref-ID")
            {
                return "want one X-Entity-Ref-ID header";
            }
            var id = (string?)headers[0]?["Value"] ?? "";
            seen.Add(id);
            return When(id.Length < 16, "the header value is too short to be unique");
        }
        Expect("prevent-threading", Want("POST", "/v1/email", Check), Want("POST", "/v1/email", Check));
        Assert("prevent-threading uses a different value per message", seen.Count == 2 && seen[0] != seen[1], string.Join(",", seen));
    }

    private async Task NewsletterContacts()
    {
        await RunOnce("newsletter-contacts");
        Expect("newsletter-contacts",
            Want("POST", "/v1/contacts", b => Problem(Eq(b, "email", EmailTo), NonEmpty(b, "consent_statement"), Eq(b, "name", "Grace Example"))),
            Want("POST", "/v1/contacts/tags", b => Problem(Eq(b, "email", EmailTo), Eq(b, "tag", "vip"))),
            Want("POST", "/v1/contacts/tags/remove", b => Problem(Eq(b, "email", EmailTo), Eq(b, "tag", "vip"))),
            Want("GET", "/v1/contacts", null, "limit=10&tag=newsletter"),
            Want("GET", "/v1/lists"));
    }

    /// <summary>The confirmation link has to work once, and not when it was changed or has expired.</summary>
    private async Task DoubleOptIn()
    {
        var url = await Start("double-opt-in", "Examples", ["double-opt-in"], new() { ["CONFIRM_TTL_SECONDS"] = "3600" });
        if (url is null)
        {
            return;
        }

        var (status, _) = await Post($"{url}/subscribe", """{"email":"not an address"}""");
        Assert("double-opt-in refuses a bad address", status == 400, status.ToString());
        (status, _) = await Post($"{url}/subscribe", "not json");
        Assert("double-opt-in refuses a body that is not JSON", status == 400, status.ToString());
        Expect("double-opt-in bad input sends nothing");

        (status, _) = await Post($"{url}/subscribe", $$"""{"email":"{{EmailTo}}"}""");
        Assert("double-opt-in accepts a sign-up", status == 202, status.ToString());
        var path = "";
        Expect("double-opt-in sends the confirmation email", Want("POST", "/v1/email", b =>
        {
            var match = ConfirmLink().Match((string?)b?["TextBody"] ?? "");
            if (!match.Success)
            {
                return "no confirmation link in the text body";
            }
            path = match.Groups[1].Value;
            return Problem(Eq(b, "To", EmailTo), Eq(b, "From", EmailFrom));
        }));
        if (path == "")
        {
            return;
        }

        var changed = path[..^1] + (path.EndsWith('A') ? "B" : "A");
        Assert("double-opt-in refuses a changed link", (await Get(url + changed)).Status == 400, changed);
        Assert("double-opt-in refuses a missing token", (await Get(url + "/confirm")).Status == 400, "");
        Expect("double-opt-in adds nobody for a bad link");

        Assert("double-opt-in confirms with the real link", (await Get(url + path)).Status == 200, path);
        Expect("double-opt-in adds the contact", Want("POST", "/v1/contacts", b => Problem(
            Eq(b, "email", EmailTo),
            When(!((string?)b?["consent_statement"] ?? "").Contains("double opt-in"), "the consent statement does not say how consent was given"))));

        // A server whose links are already expired when they are issued.
        var expired = await Start("double-opt-in (expiring)", "Examples", ["double-opt-in"], new() { ["CONFIRM_TTL_SECONDS"] = "-60" });
        if (expired is null)
        {
            return;
        }
        await Post($"{expired}/subscribe", $$"""{"email":"{{EmailTo}}"}""");
        path = "";
        Expect("double-opt-in (expiring) sends the email", Want("POST", "/v1/email", b =>
        {
            var match = ConfirmLink().Match((string?)b?["TextBody"] ?? "");
            path = match.Success ? match.Groups[1].Value : "";
            return "";
        }));
        Assert("double-opt-in refuses an expired link", path != "" && (await Get(expired + path)).Status == 400, path);
        Expect("double-opt-in adds nobody for an expired link");
    }

    private async Task Inbound()
    {
        var url = await Start("inbound", "Examples", ["inbound"], new() { ["PRAWNWIRE_WEBHOOK_SECRET"] = WebhookSecret });
        if (url is null)
        {
            return;
        }
        var body = EventBody("agent.message.received");

        var status = await Webhook(url, body, Signature(body, DateTimeOffset.UtcNow.ToUnixTimeSeconds()));
        Assert("inbound accepts a good signature", status == 200, status.ToString());
        Expect("inbound reads the message and replies in its thread",
            Want("GET", $"{MailboxPath}/messages/{MessageId}"),
            Want("POST", $"{MailboxPath}/messages", b => Problem(Eq(b, "reply_to", MessageId), NonEmpty(b, "text"))));

        await BadSignatures("inbound", url, body);

        var other = EventBody("agent.message.delivered");
        status = await Webhook(url, other, Signature(other, DateTimeOffset.UtcNow.ToUnixTimeSeconds()));
        Assert("inbound ignores other events", status == 200, status.ToString());
        Expect("inbound does nothing for other events");
    }

    /// <summary>Sends the deliveries a webhook route has to refuse and checks none reached the API.</summary>
    private async Task BadSignatures(string name, string url, byte[] body)
    {
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var changed = Encoding.UTF8.GetBytes(Encoding.UTF8.GetString(body).Replace("order", "ordeX"));
        var cases = new (string What, byte[] Body, string? Header)[]
        {
            ("a wrong signature", body, $"t={now},v1={new string('0', 64)}"),
            ("a body that was changed", changed, Signature(body, now)),
            ("a stale timestamp", body, Signature(body, now - 3600)),
            ("a missing header", body, null),
            ("a header that is not a signature", body, "garbage"),
        };
        foreach (var (what, caseBody, header) in cases)
        {
            var status = await Webhook(url, caseBody, header);
            Assert($"{name} refuses {what}", status == 401, status.ToString());
        }
        Expect($"{name} does nothing for bad signatures");
    }

    /// <summary>A framework app: the send route and the webhook route.</summary>
    private async Task App(string name, string project)
    {
        var url = await Start(name, project, [], new() { ["PRAWNWIRE_WEBHOOK_SECRET"] = WebhookSecret });
        if (url is null)
        {
            return;
        }
        Task<(int Status, string Body)> Send(string body) => Post($"{url}/send", body);

        var (status, reply) = await Send($$"""{"to":"{{EmailTo}}","subject":"Hi","text":"A body"}""");
        Assert($"{name} sends", status == 200 && reply.Contains("\"messageId\""), $"{status} {reply}");
        Expect($"{name} sends one email", Want("POST", "/v1/email", b => Problem(
            Eq(b, "From", EmailFrom), Eq(b, "To", EmailTo), Eq(b, "Subject", "Hi"), Eq(b, "TextBody", "A body"))));

        var invalid = new Dictionary<string, string>
        {
            ["a bad address"] = """{"to":"nope","subject":"s","text":"t"}""",
            ["a display name"] = """{"to":"Grace <grace@example.org>","subject":"s","text":"t"}""",
            ["an empty subject"] = """{"to":"grace@example.org","subject":"","text":"t"}""",
            ["a subject with a newline"] = """{"to":"grace@example.org","subject":"a\nBcc: x@example.com","text":"t"}""",
            ["an empty text"] = """{"to":"grace@example.org","subject":"s","text":""}""",
            ["a field the route ignores"] = """{"to":"grace@example.org","subject":"s","text":"t","bcc":"x@example.com"}""",
            ["text that is not JSON"] = "not json",
            ["JSON that is not an object"] = "[]",
        };
        foreach (var (what, body) in invalid)
        {
            (status, _) = await Send(body);
            Assert($"{name} refuses {what}", status == 400, status.ToString());
        }
        (status, _) = await Send($$"""{"to":"grace@example.org","subject":"s","text":"{{new string('x', 1_500_000)}}"}""");
        Assert($"{name} refuses a huge body", status == 413, status.ToString());
        Expect($"{name} sends nothing for invalid input");

        (status, reply) = await Send("""{"to":"refused@example.com","subject":"s","text":"t"}""");
        Assert($"{name} answers 502 when the API refuses", status == 502, status.ToString());
        Assert($"{name} does not echo the API's error or the key",
            !reply.Contains("SECRET-UPSTREAM-DETAIL") && !reply.Contains(Mock.ApiKey) && !reply.Contains("ErrorCode"), reply);
        Expect($"{name} made the refused send", Want("POST", "/v1/email"));

        var evt = EventBody("agent.message.received");
        status = await Webhook(url, evt, Signature(evt, DateTimeOffset.UtcNow.ToUnixTimeSeconds()));
        Assert($"{name} accepts a good webhook", status == 200, status.ToString());
        await BadSignatures(name, url, evt);
    }

    // ---- running things ----

    private ProcessStartInfo Launch(string project, string[] args, Dictionary<string, string> extra)
    {
        var info = new ProcessStartInfo("dotnet")
        {
            WorkingDirectory = _workDir,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        info.ArgumentList.Add(Path.Combine(_root, project, "bin", "Release", "net8.0", project + ".dll"));
        foreach (var arg in args)
        {
            info.ArgumentList.Add(arg);
        }
        info.Environment.Clear();
        var env = new Dictionary<string, string>
        {
            ["PATH"] = Environment.GetEnvironmentVariable("PATH")!,
            ["HOME"] = _workDir,
            ["DOTNET_NOLOGO"] = "1",
            ["PRAWNWIRE_API_KEY"] = Mock.ApiKey,
            ["PRAWNWIRE_BASE_URL"] = _mock.Url,
            ["EMAIL_FROM"] = EmailFrom,
            ["EMAIL_TO"] = EmailTo,
            ["CONFIRM_SECRET"] = "e2e-confirm-secret-not-real",
            ["PORT"] = "0",
        };
        foreach (var (key, value) in extra)
        {
            env[key] = value;
        }
        foreach (var (key, value) in env)
        {
            info.Environment[key] = value;
        }
        return info;
    }

    private async Task<string> RunOnce(string example)
    {
        using var process = Process.Start(Launch("Examples", [example], []))!;
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        var stdout = process.StandardOutput.ReadToEndAsync(timeout.Token);
        var stderr = process.StandardError.ReadToEndAsync(timeout.Token);
        await process.WaitForExitAsync(timeout.Token);
        var output = await stdout + await stderr;
        Assert($"{example} exits 0", process.ExitCode == 0, output);
        return output;
    }

    /// <summary>Starts a server and waits until it prints that it is listening. Returns its base URL.</summary>
    private async Task<string?> Start(string name, string project, string[] args, Dictionary<string, string> extra)
    {
        var process = Process.Start(Launch(project, args, extra))!;
        _processes.Add(process);
        process.ErrorDataReceived += (_, e) => { lock (_logs) { _logs.AppendLine(e.Data); } };
        process.BeginErrorReadLine();

        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        while (await process.StandardOutput.ReadLineAsync(timeout.Token) is { } line)
        {
            if (line.StartsWith("listening on :"))
            {
                _ = Task.Run(async () =>
                {
                    while (await process.StandardOutput.ReadLineAsync() is { } rest)
                    {
                        lock (_logs) { _logs.AppendLine(rest); }
                    }
                });
                Assert($"{name} starts", true, "");
                return "http://127.0.0.1:" + line["listening on :".Length..].Trim();
            }
            lock (_logs) { _logs.AppendLine(line); }
        }
        Assert($"{name} starts", false, "it exited before it listened");
        return null;
    }

    private static async Task<(int Status, string Body)> Get(string url)
    {
        using var response = await Http.GetAsync(url);
        return ((int)response.StatusCode, await response.Content.ReadAsStringAsync());
    }

    private static async Task<(int Status, string Body)> Post(string url, string body)
    {
        using var response = await Http.PostAsync(url, new StringContent(body, Encoding.UTF8, "application/json"));
        return ((int)response.StatusCode, await response.Content.ReadAsStringAsync());
    }

    private static async Task<int> Webhook(string url, byte[] body, string? signature)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, $"{url}/webhook") { Content = new ByteArrayContent(body) };
        request.Content.Headers.ContentType = new("application/json");
        if (signature is not null)
        {
            request.Headers.Add("Prawnwire-Signature", signature);
        }
        using var response = await Http.SendAsync(request);
        return (int)response.StatusCode;
    }

    // ---- signing, written here on purpose: the test must not borrow the SDK's code ----

    private static string Signature(byte[] body, long t)
    {
        var signed = Encoding.UTF8.GetBytes($"{t}.").Concat(body).ToArray();
        var mac = HMACSHA256.HashData(Encoding.UTF8.GetBytes(WebhookSecret), signed);
        return $"t={t},v1={Convert.ToHexString(mac).ToLowerInvariant()}";
    }

    private static byte[] EventBody(string type) => Encoding.UTF8.GetBytes(
        $$"""{"id":"evt_1842","type":"{{type}}","createdAt":"2026-12-10T09:31:04.000Z","orgId":"0b7f3c1e-5a2d-4c8e-9f10-6d3e2a1b4c5d","data":{"contactId":null,"ref":null,"approximate":false,"detail":{"mailbox":"walk-3@example.com","messageId":"{{MessageId}}","folder":"inbox","from":"grace@example.org","subject":"Question about my order"} } }""");

    // ---- checking the requests the mock saw ----

    private sealed record Wanted(string Method, string Path, Func<JsonNode?, string>? Check, string Query);

    private static Wanted Want(string method, string path, Func<JsonNode?, string>? check = null, string query = "") =>
        new(method, path, check, query);

    /// <summary>Compares the requests since the last Expect with the wanted ones, in order.</summary>
    private void Expect(string name, params Wanted[] wanted)
    {
        var got = _mock.Take();
        if (got.Count != wanted.Length)
        {
            Assert($"{name}: request count", false,
                $"want {wanted.Length}, got {got.Count}: {string.Join(", ", got.Select(c => c.Method + " " + c.Path))}");
            return;
        }
        for (var i = 0; i < wanted.Length; i++)
        {
            var (call, want) = (got[i], wanted[i]);
            var message = Problem(
                When(call.Method != want.Method, "method was " + call.Method),
                When(call.Path != want.Path, "path was " + call.Path),
                When(call.Query != want.Query, "query was " + call.Query),
                When(call.Auth != "Bearer " + Mock.ApiKey, "the key was not sent as a bearer token"));
            if (message == "" && want.Check is not null)
            {
                message = want.Check(call.Body);
            }
            Assert($"{name}: request {i + 1} ({want.Method} {want.Path})", message == "", message);
        }
    }

    private void Assert(string name, bool ok, string detail)
    {
        _checks++;
        if (ok)
        {
            Console.WriteLine($"ok   {name}");
            return;
        }
        Console.WriteLine($"FAIL {name}");
        _failures.Add($"{name}: {detail}");
    }

    private static string Eq(JsonNode? b, string key, string? want)
    {
        var got = b?[key] is JsonValue value && value.TryGetValue<string>(out var s) ? s : null;
        return got == want ? "" : $"{key}: want {want}, got {got}";
    }

    private static string NonEmpty(JsonNode? b, string key) =>
        string.IsNullOrEmpty(b?[key] is JsonValue value && value.TryGetValue<string>(out var s) ? s : null) ? $"{key} is empty" : "";

    private static string Decoded(JsonNode? b, string key, string want)
    {
        try
        {
            var got = Encoding.UTF8.GetString(Convert.FromBase64String((string?)b?[key] ?? ""));
            return got == want ? "" : $"{key} does not decode to the file content";
        }
        catch (FormatException)
        {
            return $"{key} is not base64";
        }
    }

    private static string When(bool bad, string message) => bad ? message : "";

    private static string Problem(params string[] messages) => string.Join("; ", messages.Where(m => m != ""));
}
