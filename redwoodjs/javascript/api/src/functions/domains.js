import { failed, webHandler } from 'src/lib/respond'
import { getClient } from 'src/lib/config'

export const handler = webHandler(async () => {
  try {
    const domains = await getClient().domains.list()
    return Response.json({ domains: domains.map(({ domain, status }) => ({ domain, status })) })
  } catch (error) {
    return failed('list domains', error)
  }
})
