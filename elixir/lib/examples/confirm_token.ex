defmodule Examples.ConfirmToken do
  @moduledoc """
  A confirmation token is `<email>.<expiry>.<signature>`: the address and the Unix time
  it stops working, both base64url, and an HMAC SHA-256 of the first two parts keyed with
  CONFIRM_SECRET. Nothing is stored: the app can check a token it issued before a restart.
  """

  @doc "Makes a token for `email` that works until `expires_at` (Unix seconds)."
  def create(secret, email, expires_at) do
    payload = Base.url_encode64(email, padding: false) <> "." <> Integer.to_string(expires_at)
    payload <> "." <> sign(secret, payload)
  end

  @doc "`{:ok, email}` for a token that is genuine and has not expired, `:error` for anything else."
  def verify(secret, token, now) when is_binary(token) do
    with [email, expiry, signature] <- String.split(token, "."),
         # Compare the signatures in constant time, and only then trust the payload.
         true <- Plug.Crypto.secure_compare(sign(secret, email <> "." <> expiry), signature),
         {expires_at, ""} <- Integer.parse(expiry),
         true <- now <= expires_at,
         {:ok, email} <- Base.url_decode64(email, padding: false) do
      {:ok, email}
    else
      _ -> :error
    end
  end

  def verify(_secret, _token, _now), do: :error

  defp sign(secret, payload) do
    :hmac |> :crypto.mac(:sha256, secret, payload) |> Base.url_encode64(padding: false)
  end
end
