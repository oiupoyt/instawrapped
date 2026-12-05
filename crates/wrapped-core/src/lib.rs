//! Parsing and statistics for Instagram data exports.
//!
//! Pure computation: no file system, network or clock access, so the same
//! code runs natively in tests and as WASM in the browser.
//!
//! ```text
//! ExportBuilder::add_file(path, bytes) ... -> finish() -> Export
//! stats::summary(&export, tz)            -> years and date span for the picker
//! stats::compute(&export, &options)      -> Wrapped (one Option per slide group)
//! ```

#[cfg(feature = "zip")]
pub mod archive;
pub mod clock;
pub mod dm;
pub mod fix;
mod html;
pub mod model;
pub mod parse;
pub mod stats;
pub mod text;

pub use model::Export;
pub use parse::{ExportBuilder, wants};
pub use stats::{Options, Summary, Wrapped, compute, summary};
