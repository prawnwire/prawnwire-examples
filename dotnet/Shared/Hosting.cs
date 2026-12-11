using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Prawnwire;

namespace Examples.Shared;

/// <summary>Setup the servers share.</summary>
public static class Hosting
{
    /// <summary>Listens on PORT (3000 when unset; 0 picks a free port) and keeps the console quiet.</summary>
    public static void UseExampleDefaults(this WebApplicationBuilder builder)
    {
        builder.WebHost.UseUrls($"http://*:{Env.Get("PORT", "3000")}");
        builder.Logging.SetMinimumLevel(LogLevel.Warning);
    }

    /// <summary>
    /// Registers <see cref="PrawnwireClient"/> (from PRAWNWIRE_API_KEY) and the <see cref="MailService"/> the
    /// two apps use. Missing settings stop the app at startup, not on the first request.
    /// </summary>
    public static void AddMailService(this WebApplicationBuilder builder)
    {
        var from = Env.Require("EMAIL_FROM");
        var webhookSecret = Env.Require("PRAWNWIRE_WEBHOOK_SECRET");

        builder.Services.AddPrawnwire(Env.ConfigureClient);
        builder.Services.AddTransient(services =>
            new MailService(services.GetRequiredService<PrawnwireClient>(), from, webhookSecret));
    }

    /// <summary>The port the server really listens on. Call it once the server has started.</summary>
    public static int BoundPort(this WebApplication app) =>
        new Uri(app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First()).Port;

    /// <summary>Prints the port once the server accepts connections.</summary>
    public static void AnnounceListening(this WebApplication app) =>
        app.Lifetime.ApplicationStarted.Register(() => Console.WriteLine($"listening on :{app.BoundPort()}"));
}
