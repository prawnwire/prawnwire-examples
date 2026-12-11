// A 1x1 PNG. Use your own logo in real mail.
const logo = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';

export default defineEventHandler(async (event) => {
  const { to } = await readJson(event);
  if (!isEmail(to)) return invalid(event, ['to']);

  try {
    const sent = await getClient().emails.send({
      from: from(),
      to,
      subject: 'An inline image',
      // The HTML points at the attachment's contentId with the cid: scheme.
      html: '<p>Our logo:</p><img src="cid:logo" alt="Logo" width="64" height="64">',
      text: 'Our logo is shown in the HTML version of this message.',
      attachments: [{ filename: 'logo.png', content: logo, contentType: 'image/png', contentId: 'logo' }],
      tag: 'nuxt-cid',
    });
    return json(event, { id: sent.messageId }, 202);
  } catch (error) {
    return failed(event, 'send cid', error);
  }
});
