// The emailed link opens this page. It only shows a button: a mail scanner that prefetches links
// would otherwise subscribe people who never clicked.
export default defineEventHandler((event) => {
  const { token } = getQuery(event);
  if (!readToken(token, required('DOUBLE_OPTIN_SECRET'))) {
    return page(event, 400, '<p>This link is not valid or has expired. Please subscribe again.</p>');
  }
  return page(
    event,
    200,
    `<form method="post" action="/double-optin/confirm"><input type="hidden" name="token" value="${escapeHtml(String(token))}"><button type="submit">Confirm my subscription</button></form>`,
  );
});
