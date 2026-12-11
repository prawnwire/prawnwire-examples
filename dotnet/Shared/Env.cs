using Prawnwire;

namespace Examples.Shared;

/// <summary>Reads the environment and builds the client. Every example uses it.</summary>
public static class Env
{
    /// <summary>A variable that has to be set.</summary>
    public static string Require(string name) =>
        Environment.GetEnvironmentVariable(name) is { } value && !string.IsNullOrWhiteSpace(value)
            ? value
            : throw new InvalidOperationException($"{name} is not set: copy .env.example to .env and load it (see the README)");

    /// <summary>A variable with a default.</summary>
    public static string Get(string name, string fallback) =>
        Environment.GetEnvironmentVariable(name) is { } value && !string.IsNullOrWhiteSpace(value) ? value : fallback;

    /// <summary>Applies PRAWNWIRE_BASE_URL when it is set. The key is read from PRAWNWIRE_API_KEY by the client itself.</summary>
    public static void ConfigureClient(PrawnwireClientOptions options)
    {
        if (Environment.GetEnvironmentVariable("PRAWNWIRE_BASE_URL") is { Length: > 0 } baseUrl)
        {
            options.BaseUrl = baseUrl;
        }
    }

    /// <summary>A client for the plain examples. Apps get theirs from dependency injection instead.</summary>
    public static PrawnwireClient Client()
    {
        var options = new PrawnwireClientOptions();
        ConfigureClient(options);
        return new PrawnwireClient(options);
    }
}
