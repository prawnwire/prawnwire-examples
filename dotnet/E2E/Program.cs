// Runs every example and every app route against the mock API in Mock.cs and checks that each
// request was the expected one. The only argument is the directory of the built solution
// (test.sh builds it).
using E2E;

if (args.Length != 1)
{
    Console.Error.WriteLine("usage: E2E <solution directory>");
    return 2;
}

await using var mock = await Mock.StartAsync();
await using var harness = new Harness(Path.GetFullPath(args[0]), mock);
return await harness.RunAsync();
