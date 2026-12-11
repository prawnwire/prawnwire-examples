# Prawnwire examples

Small, working projects that send and receive email with [Prawnwire](https://prawnwire.com). Pick your language or framework, copy its `.env.example` to `.env`, add an API key and run it. Each folder's README has the steps.

| JavaScript and TypeScript | Other languages |
| --- | --- |
| [Next.js](nextjs) | [Python](python): Flask, FastAPI, Django |
| [Express](express) | [Ruby](ruby): Rails, Sinatra |
| [Hono](hono) | [PHP](php): Slim, Symfony |
| [Bun](bun) | [Laravel](laravel) |
| [Remix](remix) | [Go](go): Chi, Gin |
| [Nuxt](nuxt) | [Java](java): Spring Boot, Javalin |
| [SvelteKit](sveltekit) | [.NET](dotnet): minimal API, MVC |
| [Astro](astro) | [Elixir](elixir): Phoenix |
| [RedwoodJS](redwoodjs) | [Rust](rust): Axum |
| [TanStack Start](tanstack) | |
| [End-to-end tests](e2e) with Playwright | |

## What the examples show

- Send one email, or a batch
- Attach files and show images inside the message
- List your domains
- Keep Gmail from grouping separate messages
- Double opt-in for a newsletter
- Receive mail in an agent mailbox, check the webhook signature and reply
- Add newsletter contacts

Start with a test key (`pw_test_`): it checks each send and delivers nothing.

## Tests

Every folder has a `test.sh` that runs all of its examples against a local stand-in for the Prawnwire API. It needs no key.
