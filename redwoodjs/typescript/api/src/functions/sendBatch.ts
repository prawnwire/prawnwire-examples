import { failed, invalid, readJson, webHandler } from 'src/lib/respond'
import { from, getClient } from 'src/lib/config'
import { isEmail } from 'src/lib/validate'

export const handler = webHandler(async (request: Request) => {
  const { recipients } = await readJson(request)
  if (!Array.isArray(recipients) || recipients.length < 1 || recipients.length > 50 || !recipients.every(isEmail)) {
    return invalid(['recipients'])
  }

  try {
    const results = await getClient().emails.sendBatch(
      recipients.map((to) => ({
        from: from(),
        to,
        subject: 'Your weekly summary',
        text: 'Here is what happened this week.',
        tag: 'redwoodjs-batch',
      })),
    )
    // The batch call succeeds even when some messages are refused: report each one.
    return Response.json({
      results: results.map((result, index) =>
        result.ok
          ? { to: recipients[index], status: 'sent', id: result.messageId }
          : { to: recipients[index], status: 'refused', code: result.errorCode },
      ),
    })
  } catch (error) {
    return failed('send batch', error)
  }
})
