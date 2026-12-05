//! Browser bindings for `wrapped-core`. Runs inside a Web Worker: the zip is
//! read from the user's `File` in slices with `FileReaderSync`, so a
//! multi-gigabyte export never has to fit in memory and nothing is sent
//! over the network.

use std::io::{self, Read, Seek, SeekFrom};

use js_sys::Uint8Array;
use wasm_bindgen::prelude::*;
use web_sys::{Blob, FileReaderSync};
use wrapped_core::{Export, ExportBuilder, Options, archive};

/// Bytes fetched from the Blob per read. Zip parsing issues many small reads.
const CHUNK: u64 = 1 << 20;

/// `Read + Seek` over a `Blob`, with a one-chunk cache.
struct BlobReader {
    blob: Blob,
    reader: FileReaderSync,
    len: u64,
    pos: u64,
    cache_start: u64,
    cache: Vec<u8>,
}

impl BlobReader {
    fn new(blob: Blob) -> Result<Self, JsValue> {
        Ok(Self {
            len: blob.size() as u64,
            blob,
            reader: FileReaderSync::new()?,
            pos: 0,
            cache_start: 0,
            cache: Vec::new(),
        })
    }

    fn fill(&mut self, at: u64, min: u64) -> io::Result<()> {
        let end = (at + CHUNK.max(min)).min(self.len);
        let slice = self
            .blob
            .slice_with_f64_and_f64(at as f64, end as f64)
            .map_err(js_err)?;
        let buf = self.reader.read_as_array_buffer(&slice).map_err(js_err)?;
        self.cache = Uint8Array::new(&buf).to_vec();
        self.cache_start = at;
        Ok(())
    }
}

fn js_err(e: JsValue) -> io::Error {
    io::Error::other(e.as_string().unwrap_or_else(|| format!("{e:?}")))
}

impl Read for BlobReader {
    fn read(&mut self, out: &mut [u8]) -> io::Result<usize> {
        if self.pos >= self.len || out.is_empty() {
            return Ok(0);
        }
        let cached = self.cache_start..self.cache_start + self.cache.len() as u64;
        if !cached.contains(&self.pos) {
            self.fill(self.pos, out.len() as u64)?;
        }
        let offset = (self.pos - self.cache_start) as usize;
        let n = out.len().min(self.cache.len() - offset);
        out[..n].copy_from_slice(&self.cache[offset..offset + n]);
        self.pos += n as u64;
        Ok(n)
    }
}

impl Seek for BlobReader {
    fn seek(&mut self, to: SeekFrom) -> io::Result<u64> {
        let next = match to {
            SeekFrom::Start(n) => Some(n),
            SeekFrom::End(d) => self.len.checked_add_signed(d),
            SeekFrom::Current(d) => self.pos.checked_add_signed(d),
        };
        self.pos =
            next.ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "seek before start"))?;
        Ok(self.pos)
    }
}

/// One loaded export. Feed zips and/or loose files, call `finish`, then ask
/// for `summary` and `compute` as often as the user changes the range.
#[wasm_bindgen]
pub struct Session {
    builder: Option<ExportBuilder>,
    export: Option<Export>,
    /// The zips this session read, kept so one image (the owner's profile
    /// photo) can be pulled out later without reading anything else.
    zips: Vec<Blob>,
}

#[wasm_bindgen]
impl Session {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Session {
        Session {
            builder: Some(ExportBuilder::new()),
            export: None,
            zips: Vec::new(),
        }
    }

    /// Bytes of an image inside the loaded zips, by its export path.
    /// Returns `undefined` when no zip has it (or it is not an image).
    #[wasm_bindgen(js_name = readImage)]
    pub fn read_image(&self, path: &str) -> Option<Vec<u8>> {
        self.zips.iter().find_map(|blob| {
            let reader = BlobReader::new(blob.clone()).ok()?;
            archive::read_image(reader, path)
        })
    }

    /// Whether a loose file from a folder upload is worth reading.
    pub fn wants(path: &str) -> bool {
        wrapped_core::wants(path)
    }

    fn builder(&mut self) -> Result<&mut ExportBuilder, JsError> {
        self.builder
            .as_mut()
            .ok_or_else(|| JsError::new("export already finished"))
    }

    /// Reads the recognised JSON entries of an export zip. Returns their count.
    #[wasm_bindgen(js_name = addZip)]
    pub fn add_zip(&mut self, blob: Blob) -> Result<u32, JsError> {
        let reader = BlobReader::new(blob.clone()).map_err(|e| JsError::new(&format!("{e:?}")))?;
        let n = archive::add_zip(self.builder()?, reader).map_err(|e| JsError::new(&e))?;
        self.zips.push(blob);
        Ok(n as u32)
    }

    #[wasm_bindgen(js_name = addFile)]
    pub fn add_file(&mut self, path: &str, bytes: &[u8]) -> Result<(), JsError> {
        self.builder()?.add_file(path, bytes);
        Ok(())
    }

    pub fn finish(&mut self) -> Result<(), JsError> {
        let builder = self
            .builder
            .take()
            .ok_or_else(|| JsError::new("export already finished"))?;
        self.export = Some(builder.finish());
        Ok(())
    }

    fn export(&self) -> Result<&Export, JsError> {
        self.export
            .as_ref()
            .ok_or_else(|| JsError::new("call finish() first"))
    }

    /// JSON `Summary`: owner, counts, available years.
    pub fn summary(&self, tz: &str) -> Result<String, JsError> {
        let s = wrapped_core::summary(self.export()?, tz).map_err(|e| JsError::new(&e))?;
        serde_json::to_string(&s).map_err(|e| JsError::new(&e.to_string()))
    }

    /// Takes JSON `Options` (`{start, end, tz}`), returns JSON `Wrapped`.
    pub fn compute(&self, options: &str) -> Result<String, JsError> {
        let opts: Options = serde_json::from_str(options)
            .map_err(|e| JsError::new(&format!("bad options: {e}")))?;
        let w = wrapped_core::compute(self.export()?, &opts).map_err(|e| JsError::new(&e))?;
        serde_json::to_string(&w).map_err(|e| JsError::new(&e.to_string()))
    }
}

impl Default for Session {
    fn default() -> Self {
        Self::new()
    }
}
