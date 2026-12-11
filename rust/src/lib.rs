//! Small helpers the examples and the Axum app share: settings, input checks, the confirmation link token
//! and the inbound webhook handler. The calls to the Prawnwire client stay in each example, where you can read them.

pub mod config;
pub mod inbound;
pub mod token;
pub mod validate;
