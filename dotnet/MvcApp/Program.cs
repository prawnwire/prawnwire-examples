using Examples.Shared;

// An ASP.NET Core MVC app: the routes are in Controllers/MailController.cs.
//
// Configuration comes from the environment: PRAWNWIRE_API_KEY, EMAIL_FROM,
// PRAWNWIRE_WEBHOOK_SECRET, and optionally PRAWNWIRE_BASE_URL and PORT.
var builder = WebApplication.CreateBuilder(args);
builder.UseExampleDefaults();
builder.AddMailService();
builder.Services.AddControllers();
var app = builder.Build();

app.MapControllers();

app.AnnounceListening();
app.Run();
