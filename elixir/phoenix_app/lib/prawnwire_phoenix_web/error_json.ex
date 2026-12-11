defmodule PrawnwirePhoenixWeb.ErrorJSON do
  @moduledoc "What a caller sees when a request fails before the controller: a status line, never the exception."

  def render(template, _assigns) do
    %{error: Phoenix.Controller.status_message_from_template(template)}
  end
end
