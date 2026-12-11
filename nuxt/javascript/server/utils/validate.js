const EMAIL = /^[^@\s]{1,64}@[^@\s]+\.[^@\s]+$/;

export const isEmail = (value) => typeof value === "string" && value.length <= 254 && EMAIL.test(value);

/** A header-safe single line of 1 to `max` characters. */
export const isLine = (value, max = 200) =>
  typeof value === "string" && value.length >= 1 && value.length <= max && !/[\r\n]/.test(value);

export const isText = (value, max = 5000) => typeof value === "string" && value.length >= 1 && value.length <= max;

/** Escape text before it goes into an HTML body. */
export const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
