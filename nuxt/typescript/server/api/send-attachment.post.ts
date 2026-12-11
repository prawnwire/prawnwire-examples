export default defineEventHandler(async (event) => {
  const { to } = await readJson(event);
  if (!isEmail(to)) return invalid(event, ['to']);

  try {
    const sent = await getClient().emails.send({
      from: from(),
      to,
      subject: 'Your report',
      text: 'The report is attached.',
      // Bytes are base64 encoded for you. A string is taken to be base64 already.
      attachments: [{ filename: 'report.csv', content: Buffer.from('name,plan\nGrace Example,pro\n'), contentType: 'text/csv' }],
      tag: 'nuxt-attachment',
    });
    return json(event, { id: sent.messageId }, 202);
  } catch (error) {
    return failed(event, 'send attachment', error);
  }
});
