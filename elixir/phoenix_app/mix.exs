defmodule PrawnwirePhoenix.MixProject do
  use Mix.Project

  def project do
    [
      app: :prawnwire_phoenix,
      version: "0.1.0",
      elixir: "~> 1.15",
      start_permanent: Mix.env() == :prod,
      deps: deps()
    ]
  end

  def application do
    [mod: {PrawnwirePhoenix.Application, []}, extra_applications: [:logger]]
  end

  defp deps do
    [
      {:prawnwire, "~> 0.1.0"},
      {:phoenix, "~> 1.7"},
      {:bandit, "~> 1.5"},
      {:jason, "~> 1.4"}
    ]
  end
end
