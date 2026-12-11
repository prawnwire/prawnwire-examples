defmodule PrawnwirePhoenix.Mail do
  @moduledoc """
  What the routes do: check the input, send with the Prawnwire client, and say what
  went wrong without leaking it. The controller only turns the answer into HTTP.
  """
  require Logger

  @fields ~w(to subject text)
  @email ~r/\A[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(\.[A-Za-z0-9\-]+)+\z/

  @doc """
  Sends one message. `params` is the decoded JSON body of `POST /send`.

  Returns `{:ok, message_id}`, `{:invalid, message}` with a message that is safe to show a
  caller, or `:failed` when Prawnwire refused or could not be reached.
  """
  def send_email(params) do
    with {:ok, %{to: to, subject: subject, text: text}} <- validate(params) do
      message = %{from: Application.fetch_env!(:prawnwire_phoenix, :from), to: to, subject: subject, text: text}

      case Prawnwire.Emails.send(Prawnwire.client(), message) do
        {:ok, sent} ->
          {:ok, sent.message_id}

        {:error, %Prawnwire.Error{} = error} ->
          # The detail goes to our log, never to the caller: it can name recipients or
          # domains. The status and code are enough to look it up.
          Logger.warning("send refused: status=#{error.status} code=#{inspect(error.code)}")
          :failed
      end
    end
  end

  @doc """
  Checks a webhook delivery. `raw_body` must be the bytes of the request, not a parsed and
  re-encoded document, and `signature` the Prawnwire-Signature header (or `""`).
  """
  def verify_webhook(raw_body, signature) do
    Prawnwire.Webhooks.verify_signature(raw_body, signature, Application.fetch_env!(:prawnwire_phoenix, :webhook_secret))
  end

  defp validate(%{"to" => to, "subject" => subject, "text" => text} = params)
       when is_binary(to) and is_binary(subject) and is_binary(text) do
    to = String.trim(to)

    cond do
      Enum.any?(Map.keys(params), &(&1 not in @fields)) ->
        {:invalid, "the body must be one JSON object with to, subject and text"}

      String.length(to) > 254 or not Regex.match?(@email, to) ->
        {:invalid, "to must be one email address"}

      subject == "" or String.length(subject) > 200 or String.match?(subject, ~r/[\x00-\x1f\x7f]/) ->
        {:invalid, "subject must be 1 to 200 characters on one line"}

      text == "" or byte_size(text) > 10_000 ->
        {:invalid, "text must be 1 to 10000 bytes"}

      true ->
        {:ok, %{to: to, subject: subject, text: text}}
    end
  end

  defp validate(_params), do: {:invalid, "the body must be one JSON object with to, subject and text"}
end
