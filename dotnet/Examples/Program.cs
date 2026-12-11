using Examples;

// dotnet run --project Examples -- <example>
var examples = new SortedDictionary<string, Func<Task>>
{
    ["basic-send"] = BasicSend.RunAsync,
    ["batch-send"] = BatchSend.RunAsync,
    ["attachments"] = Attachments.RunAsync,
    ["cid-attachments"] = CidAttachments.RunAsync,
    ["domains"] = Domains.RunAsync,
    ["prevent-threading"] = PreventThreading.RunAsync,
    ["double-opt-in"] = DoubleOptIn.RunAsync,
    ["inbound"] = Inbound.RunAsync,
    ["newsletter-contacts"] = NewsletterContacts.RunAsync,
};

if (args.Length != 1 || !examples.TryGetValue(args[0], out var run))
{
    Console.Error.WriteLine("usage: dotnet run --project Examples -- <example>");
    Console.Error.WriteLine("examples: " + string.Join(", ", examples.Keys));
    return 2;
}

await run();
return 0;
