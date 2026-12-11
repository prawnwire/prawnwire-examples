using Examples.Shared;

namespace Examples;

/// <summary>Domains: list the domains of your organization and whether each is verified.</summary>
public static class Domains
{
    public static async Task RunAsync()
    {
        var client = Env.Client();

        // Needs the domains:read scope.
        var domains = await client.Domains.ListAsync();

        foreach (var domain in domains)
        {
            var verified = domain.VerifiedAt is null ? "not verified yet" : $"verified at {domain.VerifiedAt}";
            Console.WriteLine($"{domain.Domain}: {domain.Status}, {verified}");
        }
        Console.WriteLine($"{domains.Count} domains");
    }
}
