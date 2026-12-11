# Domains: list the domains of your organization and whether each is verified.
#
#   mix run examples/domains.exs
alias Examples.Env

# Needs the domains:read scope.
domains = Env.client() |> Prawnwire.Domains.list() |> Env.ok!("list domains")

for domain <- domains do
  verified =
    case domain.verified_at do
      nil -> "not verified yet"
      at -> "verified at #{at}"
    end

  IO.puts("#{domain.domain}: #{domain.status}, #{verified}")
end

IO.puts("#{length(domains)} domains")
