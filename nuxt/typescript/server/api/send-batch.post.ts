export default defineEventHandler(async (event) => {
  const { recipients } = await readJson(event);
  if (!Array.isArray(recipients) || recipients.length < 1 || recipients.length > 50 || !recipients.every(isEmail)) {
    return invalid(event, ['recipients']);
  }

  try {
    const results = await getClient().emails.sendBatch(
      recipients.map((to) => ({
        from: from(),
        to,
        subject: 'Your weekly summary',
        text: 'Here is what happened this week.',
        tag: 'nuxt-batch',
      })),
    );
    // The batch call succeeds even when some messages are refused: report each one.
    return json(event, {
      results: results.map((result, index) =>
        result.ok
          ? { to: recipients[index], status: 'sent', id: result.messageId }
          : { to: recipients[index], status: 'refused', code: result.errorCode },
      ),
    });
  } catch (error) {
    return failed(event, 'send batch', error);
  }
});
