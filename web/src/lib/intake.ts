// Collects export files from a drop or a file input. Folders are walked
// recursively. Kept: .zip, .html and .json, plus handles to the images in
// media/other/ where the owner's profile photo lives (only that one is ever
// read). Chat photos and videos are not kept.

import type { Item } from "./worker";

const keep = (path: string) =>
  /\.(zip|html|json)$/i.test(path) || /(^|\/)media\/other\/[^/]+\.(jpe?g|png|webp|heic)$/i.test(path);

export function fromFileList(files: FileList | File[]): Item[] {
  return [...files]
    .map((file) => ({ file, path: file.webkitRelativePath || file.name }))
    .filter((i) => keep(i.path));
}

function readAll(dir: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = dir.createReader();
  const out: FileSystemEntry[] = [];
  return new Promise((resolve, reject) => {
    // readEntries returns batches (100 in Chrome) until an empty one.
    const step = () =>
      reader.readEntries((batch) => {
        if (batch.length === 0) return resolve(out);
        out.push(...batch);
        step();
      }, reject);
    step();
  });
}

async function walk(entry: FileSystemEntry, out: Item[]): Promise<void> {
  if (entry.isFile) {
    const path = entry.fullPath.replace(/^\//, "");
    if (!keep(path)) return;
    const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
    out.push({ file, path });
  } else if (entry.isDirectory) {
    for (const child of await readAll(entry as FileSystemDirectoryEntry)) await walk(child, out);
  }
}

/** Must be called synchronously inside the drop handler: the items expire after it returns. */
export function fromDrop(dt: DataTransfer): Promise<Item[]> {
  const entries = [...dt.items]
    .filter((i) => i.kind === "file")
    .map((i) => i.webkitGetAsEntry())
    .filter((e): e is FileSystemEntry => e !== null);
  if (entries.length === 0) return Promise.resolve(fromFileList(dt.files));
  const out: Item[] = [];
  return Promise.all(entries.map((e) => walk(e, out))).then(() => out);
}
