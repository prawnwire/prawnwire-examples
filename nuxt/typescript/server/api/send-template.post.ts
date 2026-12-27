export default defineEventHandler(async (event) => {
  const { to, name, receiptId } = await readJson(event);
  const bad = [!isEmail(to) && 'to', !isLine(name, 100) && 'name', !isLine(receiptId, 40) && 'receiptId'].filter(Boolean) as string[];
  if (bad.length) return invalid(event, bad);

  try {
    const sent = await getClient().emails.sendWithTemplate({
      from: from(),
      to,
      templateAlias: 'receipt',
      templateModel: { name, receipt_id: receiptId },
      tag: 'nuxt-send-template',
    });
    return json(event, { id: sent.messageId }, 202);
  } catch (error) {
    return failed(event, 'send template', error);
  }
});
