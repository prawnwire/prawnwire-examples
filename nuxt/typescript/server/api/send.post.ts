export default defineEventHandler(async (event) => {
  const { to, subject, message } = await readJson(event);
  const bad = [!isEmail(to) && 'to', !isLine(subject) && 'subject', !isText(message) && 'message'].filter(Boolean) as string[];
  if (bad.length) return invalid(event, bad);

  try {
    const sent = await getClient().emails.send({
      from: from(),
      to,
      subject,
      html: `<p>${escapeHtml(message)}</p>`,
      text: message,
      tag: 'nuxt-send',
    });
    return json(event, { id: sent.messageId }, 202);
  } catch (error) {
    return failed(event, 'send', error);
  }
});
