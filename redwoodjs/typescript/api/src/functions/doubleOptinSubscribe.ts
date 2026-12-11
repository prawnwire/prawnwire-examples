import { failed, invalid, readJson, webHandler } from 'src/lib/respond'
import { from, getClient, required } from 'src/lib/config'
import { escapeHtml, isEmail, isLine } from 'src/lib/validate'
import { createToken, ttlSeconds } from 'src/lib/token'

export const handler = webHandler(async (request: Request) => {
  const { email, name } = await readJson(request)
  if (!isEmail(email) || (name !== undefined && !isLine(name, 100))) return invalid(['email', 'name'])

  // The link carries a signed token with the address and an expiry. Nothing is stored until it is confirmed.
  const token = createToken(email, name ?? null, required('DOUBLE_OPTIN_SECRET'), ttlSeconds())
  const link = `${required('APP_URL')}/.redwood/functions/doubleOptinConfirm?token=${encodeURIComponent(token)}`
  try {
    await getClient().emails.send({
      from: from(),
      to: email,
      subject: 'Confirm your subscription',
      html: `<p>Hi ${escapeHtml(name ?? 'there')},</p><p><a href="${link}">Confirm your subscription</a></p>`,
      text: `Confirm your subscription: ${link}`,
      tag: 'redwoodjs-double-optin',
    })
    // The same answer whether or not the address is already subscribed: the form leaks nothing.
    return Response.json({ status: 'confirmation_sent' }, { status: 202 })
  } catch (error) {
    return failed('send confirmation', error)
  }
})
