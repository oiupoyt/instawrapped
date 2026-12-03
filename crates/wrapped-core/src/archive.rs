//! Reading export zips. Only the JSON entries the parser recognises are
//! decompressed; photos and videos are skipped without being read.

use std::io::{Read, Seek};

use crate::parse::{ExportBuilder, wants};

/// Largest single JSON entry we will inflate. Guards against zip bombs.
const MAX_ENTRY_BYTES: u64 = 512 * 1024 * 1024;

/// Adds every recognised JSON file in the zip. Returns how many were read.
pub fn add_zip<R: Read + Seek>(builder: &mut ExportBuilder, reader: R) -> Result<usize, String> {
    let mut zip = zip::ZipArchive::new(reader).map_err(|e| format!("not a readable zip: {e}"))?;
    let mut read = 0;
    for i in 0..zip.len() {
        let mut entry = match zip.by_index(i) {
            Ok(e) => e,
            Err(e) => {
                builder.warn(format!("zip entry {i}: {e}"));
                continue;
            }
        };
        let Ok(name) = entry.name().map(|n| n.into_owned()) else {
            builder.warn(format!("zip entry {i}: file name is not valid UTF-8"));
            continue;
        };
        if !entry.is_file() || !wants(&name) {
            continue;
        }
        if entry.size() > MAX_ENTRY_BYTES {
            builder.warn(format!("{name}: skipped, larger than 512 MB"));
            continue;
        }
        let mut buf = Vec::with_capacity(entry.size() as usize);
        if let Err(e) = (&mut entry).take(MAX_ENTRY_BYTES).read_to_end(&mut buf) {
            builder.warn(format!("{name}: {e}"));
            continue;
        }
        builder.add_file(&name, &buf);
        read += 1;
    }
    Ok(read)
}
