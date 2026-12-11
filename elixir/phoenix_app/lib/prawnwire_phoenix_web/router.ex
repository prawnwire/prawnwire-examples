defmodule PrawnwirePhoenixWeb.Router do
  use Phoenix.Router

  pipeline :api do
    plug :accepts, ["json"]
  end

  scope "/", PrawnwirePhoenixWeb do
    pipe_through :api

    post "/send", MailController, :create
    post "/webhook", MailController, :webhook
  end
end
