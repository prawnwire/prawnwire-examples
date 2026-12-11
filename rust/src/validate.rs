/// Whether `value` looks like one email address. The API does the real check; this keeps junk out early.
pub fn is_email(value: &str) -> bool {
    let Some((local, domain)) = value.split_once('@') else {
        return false;
    };
    let plain = |part: &str| !part.chars().any(|c| c == '@' || c.is_whitespace());
    value.len() <= 254
        && (1..=64).contains(&local.len())
        && plain(local)
        && plain(domain)
        && domain
            .char_indices()
            .any(|(at, c)| c == '.' && at > 0 && at + 1 < domain.len())
}

/// A header-safe single line of 1 to `max` characters.
pub fn is_line(value: &str, max: usize) -> bool {
    (1..=max).contains(&value.chars().count()) && !value.contains(['\r', '\n'])
}

/// Text of 1 to `max` characters.
pub fn is_text(value: &str, max: usize) -> bool {
    (1..=max).contains(&value.chars().count())
}

/// Escape text before it goes into an HTML body.
pub fn escape_html(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' | '<' | '>' | '"' | '\'' => out.push_str(&format!("&#{};", c as u32)),
            _ => out.push(c),
        }
    }
    out
}
