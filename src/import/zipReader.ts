import JSZip from 'jszip'

export type CsvFile = {
  /** Path inside the ZIP, or the file name for a plain CSV upload. */
  name: string
  content: string
}

export type ZipInput = Blob | ArrayBuffer | Uint8Array

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04] // "PK\x03\x04"

/** Returns every `*.csv` file in the archive, regardless of folder names (they are localized). */
export async function readCsvFilesFromZip(input: ZipInput): Promise<CsvFile[]> {
  const zip = await JSZip.loadAsync(input)
  const entries = Object.values(zip.files).filter(
    (entry) => !entry.dir && entry.name.toLowerCase().endsWith('.csv'),
  )
  // Code-point order, so the result does not depend on the runtime locale.
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  return Promise.all(
    entries.map(async (entry) => ({ name: entry.name, content: await entry.async('string') })),
  )
}

async function toBytes(input: ZipInput, length: number): Promise<Uint8Array> {
  if (input instanceof Uint8Array) return input.subarray(0, length)
  if (input instanceof ArrayBuffer) return new Uint8Array(input, 0, Math.min(length, input.byteLength))
  return new Uint8Array(await input.slice(0, length).arrayBuffer())
}

export async function isZip(input: ZipInput): Promise<boolean> {
  const head = await toBytes(input, ZIP_MAGIC.length)
  return ZIP_MAGIC.every((byte, i) => head[i] === byte)
}

/**
 * Accepts either a Takeout ZIP or a single CSV file and returns the CSV files it contains.
 * Detection is by content (ZIP magic bytes), not by file extension.
 */
export async function readUpload(input: ZipInput, name = 'upload.csv'): Promise<CsvFile[]> {
  if (await isZip(input)) return readCsvFilesFromZip(input)
  const content =
    input instanceof Blob ? await input.text() : new TextDecoder('utf-8').decode(input)
  return [{ name, content }]
}
