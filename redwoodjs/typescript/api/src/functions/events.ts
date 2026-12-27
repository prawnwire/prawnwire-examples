import { failed, invalid, readJson, webHandler } from 'src/lib/respond'
import { getClient } from 'src/lib/config'
import { isEmail, isLine } from 'src/lib/validate'

export const handler = webHandler(async (request: Request) => {
  const { email, plan } = await readJson(request)
  const bad = [!isEmail(email) && 'email', !isLine(plan, 40) && 'plan'].filter(Boolean) as string[]
  if (bad.length) return invalid(bad)

  try {
    const recorded = await getClient().events.send({
      name: 'plan_upgraded',
      email,
      properties: { plan },
    })
    return Response.json({ id: recorded.id }, { status: 201 })
  } catch (error) {
    return failed('record event', error)
  }
})
