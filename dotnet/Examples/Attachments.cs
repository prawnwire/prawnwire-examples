using System.Text;
using Examples.Shared;
using Prawnwire;

namespace Examples;

/// <summary>Attachments: a file from bytes, and a file whose content is already base64.</summary>
public static class Attachments
{
    public static async Task RunAsync()
    {
        var client = Env.Client();

        // Raw bytes: the client base64 encodes them. Read them from a file with
        // File.ReadAllBytesAsync in your own code.
        var report = Encoding.UTF8.GetBytes("month,signups\n2026-10,120\n2026-11,168\n");

        // Content that is already base64 text is sent unchanged.
        var notes = Convert.ToBase64String(Encoding.UTF8.GetBytes("Notes\n- Numbers are final.\n"));

        var sent = await client.Emails.SendAsync(new SendEmailRequest
        {
            From = Env.Require("EMAIL_FROM"),
            To = Env.Require("EMAIL_TO"),
            Subject = "Your monthly report",
            Text = "The report is attached.",
            Attachments =
            [
                new EmailAttachment { Filename = "report.csv", Content = report, ContentType = "text/csv" },
                new EmailAttachment { Filename = "notes.txt", Content = notes, ContentType = "text/plain" },
            ],
        });

        Console.WriteLine($"sent {sent.MessageId}");
    }
}
