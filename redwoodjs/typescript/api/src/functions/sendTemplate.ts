import { failed, invalid, readJson, webHandler } from 'src/lib/respond'
import { from, getClient } from 'src/lib/config'
import { isEmail, isLine } from 'src/lib/validate'

export const handler = webHandler(async (request: Request) => {
  const { to, name, receiptId } = await readJson(request)
  const bad = [!isEmail(to) && 'to', !isLine(name, 100) && 'name', !isLine(receiptId, 40) && 'receiptId'].filter(Boolean) as string[]
  if (bad.length) return invalid(bad)

  try {
    const sent = await getClient().emails.sendWithTemplate({
      from: from(),
      to,
      templateAlias: 'receipt',
      templateModel: { name, receipt_id: receiptId },
      tag: 'redwoodjs-send-template',
    })
    return Response.json({ id: sent.messageId }, { status: 202 })
  } catch (error) {
    return failed('send template', error)
  }
})
