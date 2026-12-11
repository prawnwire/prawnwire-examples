using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.WebUtilities;

namespace Examples;

/// <summary>
/// A confirmation token is <c>&lt;email&gt;.&lt;expiry&gt;.&lt;signature&gt;</c>: the address and the Unix
/// time it stops working, both base64url, and an HMAC SHA-256 of the first two parts keyed with
/// CONFIRM_SECRET. Nothing is stored: the app can check a token it issued before a restart.
/// </summary>
internal sealed class ConfirmToken(byte[] secret)
{
    public string Create(string email, DateTimeOffset expires)
    {
        var payload = WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(email)) + "." + expires.ToUnixTimeSeconds();
        return payload + "." + Sign(payload);
    }

    /// <summary>The address a token was issued for, or null when it is changed or expired.</summary>
    public string? Verify(string? token, DateTimeOffset now)
    {
        var parts = token?.Split('.');
        if (parts is not [var email, var expiry, var signature])
        {
            return null;
        }

        // Compare the signatures in constant time, and only then trust the payload.
        var expected = Encoding.UTF8.GetBytes(Sign(email + "." + expiry));
        if (!CryptographicOperations.FixedTimeEquals(expected, Encoding.UTF8.GetBytes(signature)))
        {
            return null;
        }
        if (!long.TryParse(expiry, out var expires) || now.ToUnixTimeSeconds() > expires)
        {
            return null;
        }
        try
        {
            return Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(email));
        }
        catch (FormatException)
        {
            return null;
        }
    }

    private string Sign(string payload) =>
        WebEncoders.Base64UrlEncode(HMACSHA256.HashData(secret, Encoding.UTF8.GetBytes(payload)));
}
