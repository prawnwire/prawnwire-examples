import { failed, invalid, readJson, webHandler } from 'src/lib/respond'
import { from, getClient } from 'src/lib/config'
import { escapeHtml, isEmail, isLine, isText } from 'src/lib/validate'

export const handler = webHandler(async (request: Request) => {
  const { to, subject, message } = await readJson(request)
  const bad = [!isEmail(to) && 'to', !isLine(subject) && 'subject', !isText(message) && 'message'].filter(Boolean) as string[]
  if (bad.length) return invalid(bad)

  try {
    const sent = await getClient().emails.send({
      from: from(),
      to,
      subject,
      html: `<p>${escapeHtml(message)}</p>`,
      text: message,
      tag: 'redwoodjs-send',
    })
    return Response.json({ id: sent.messageId }, { status: 202 })
  } catch (error) {
    return failed('send', error)
  }
})
