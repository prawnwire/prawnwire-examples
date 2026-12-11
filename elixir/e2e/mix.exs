defmodule E2E.MixProject do
  use Mix.Project

  def project do
    [app: :e2e, version: "0.1.0", elixir: "~> 1.15", start_permanent: false, deps: deps()]
  end

  def application do
    [extra_applications: [:logger, :crypto]]
  end

  defp deps do
    [
      {:plug, "~> 1.16"},
      {:bandit, "~> 1.5"},
      {:jason, "~> 1.4"},
      {:req, "~> 0.5"}
    ]
  end
end
