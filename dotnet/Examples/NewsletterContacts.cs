using Examples.Shared;
using Prawnwire;

namespace Examples;

/// <summary>
/// Newsletter contacts: add a contact with a consent statement, tag and untag it, and read
/// contacts back. Needs an organization with Newsletters turned on and a key with contacts:write
/// and contacts:read.
/// </summary>
public static class NewsletterContacts
{
    public static async Task RunAsync()
    {
        var client = Env.Client();
        var email = Env.Require("EMAIL_TO");

        // A new contact needs a consent statement: say where the person agreed.
        var created = await client.Contacts.UpsertAsync(new UpsertContactRequest
        {
            Email = email,
            Name = "Grace Example",
            Tags = ["newsletter"],
            ConsentStatement = "Ticked the newsletter box on the sign-up form",
        });
        Console.WriteLine($"contact {created.Contact.Email}, new: {created.Created}, status: {created.Contact.Status}");

        var contact = await client.Contacts.AddTagAsync(email, "vip");
        Console.WriteLine($"tags after adding vip: {string.Join(", ", contact.Tags)}");

        contact = await client.Contacts.RemoveTagAsync(email, "vip");
        Console.WriteLine($"tags after removing vip: {string.Join(", ", contact.Tags)}");

        var page = await client.Contacts.ListAsync(new ListContactsRequest { Limit = 10, Tag = "newsletter" });
        foreach (var c in page.Contacts)
        {
            Console.WriteLine($"- {c.Email} {c.Status}");
        }

        var lists = await client.Lists.ListAsync();
        Console.WriteLine($"{lists.Count} contact lists");
    }
}
