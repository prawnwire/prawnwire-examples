use std::process;

use prawnwire::{ClientOptions, Error, Prawnwire};

/// Read `.env` when there is one. Variables that are already set win.
pub fn load_env() {
    let _ = dotenvy::dotenv();
}

/// A setting the program cannot run without. The message names the variable, never its value.
pub fn required(name: &str) -> String {
    match std::env::var(name) {
        Ok(value) if !value.is_empty() => value,
        _ => {
            eprintln!("Set {name} (see .env.example).");
            process::exit(1);
        }
    }
}

/// One client for the whole process: it is cheap to clone and holds no per-request state.
/// It reads PRAWNWIRE_API_KEY itself; PRAWNWIRE_BASE_URL points it at another API address.
pub fn client() -> Prawnwire {
    let mut options = ClientOptions::new();
    if let Ok(base_url) = std::env::var("PRAWNWIRE_BASE_URL") {
        if !base_url.is_empty() {
            options = options.base_url(base_url);
        }
    }
    match Prawnwire::with_options(None, options) {
        Ok(client) => client,
        Err(error) => fail(&error),
    }
}

/// For the example programs: print what the API answered (status and code, never the key) and stop.
pub fn fail(error: &Error) -> ! {
    eprintln!(
        "Prawnwire answered {} {}: {}",
        error.status, error.code, error.message
    );
    process::exit(1);
}

/// How long a confirmation link works, in seconds.
pub fn ttl_seconds() -> u64 {
    std::env::var("OPTIN_TTL_SECONDS")
        .ok()
        .and_then(|value| value.parse().ok())
        .unwrap_or(3600)
}
