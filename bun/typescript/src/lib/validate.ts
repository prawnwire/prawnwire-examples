const EMAIL = /^[^@\s]{1,64}@[^@\s]+\.[^@\s]+$/;

export const isEmail = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 254 && EMAIL.test(value);

/** A header-safe single line of 1 to `max` characters. */
export const isLine = (value: unknown, max = 200): value is string =>
  typeof value === "string" && value.length >= 1 && value.length <= max && !/[\r\n]/.test(value);

export const isText = (value: unknown, max = 5000): value is string =>
  typeof value === "string" && value.length >= 1 && value.length <= max;

/** Escape text before it goes into an HTML body. */
export const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
