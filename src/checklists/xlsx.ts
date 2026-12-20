/**
 * A small writer for Excel workbooks (.xlsx), just enough for the checklist
 * export: text, numbers and dates, bold headers, and green or red cells. An
 * .xlsx file is a zip of XML files; this one stores them uncompressed.
 */

/** One cell. Days are local dates such as 2026-12-18. */
export type Cell =
  | { text: string; bold?: boolean }
  | { day: string }
  | { number: number; fill?: 'green' | 'red'; percent?: boolean }
  | null

export interface Sheet {
  name: string
  rows: Cell[][]
  /** Widths of the first columns, in characters. */
  widths?: number[]
}

// Cell styles, in the order of cellXfs in styles.xml below.
const PLAIN = 0
const BOLD = 1
const DATE = 2
const GREEN = 3
const RED = 4
const PERCENT = 5

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF63BE7B"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF8696B"/></patternFill></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="6"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="14" applyNumberFormat="1"/><xf fillId="2" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf><xf fillId="3" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf><xf numFmtId="9" applyNumberFormat="1"/></cellXfs>
</styleSheet>`

/**
 * `text` without the characters XML 1.0 can't hold at all: control
 * characters, U+FFFE and U+FFFF, and halves of a surrogate pair left alone.
 */
const xmlSafe = (text: string) =>
  text.replace(
    // eslint-disable-next-line no-control-regex
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g,
    '',
  )

const escape = (text: string) =>
  xmlSafe(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/** The first `n` UTF-16 units of `text`, without cutting a character in two. */
function cut(text: string, n: number): string {
  const head = text.slice(0, n)
  return /[\ud800-\udbff]$/.test(head) ? head.slice(0, -1) : head
}

/** A, B, … Z, AA, AB, … for column `i` counted from 0. */
export function columnName(i: number): string {
  let name = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name
  }
  return name
}

/** Excel's number for a day: days since 30 December 1899. */
export function excelDay(day: string): number {
  const [y, m, d] = day.split('-').map(Number)
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000
}

function cellXml(cell: Cell, ref: string): string {
  if (!cell) return ''
  if ('text' in cell) {
    const style = cell.bold ? ` s="${BOLD}"` : ''
    return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${escape(cell.text)}</t></is></c>`
  }
  if ('day' in cell) {
    return `<c r="${ref}" s="${DATE}"><v>${excelDay(cell.day)}</v></c>`
  }
  const style =
    cell.fill === 'green'
      ? GREEN
      : cell.fill === 'red'
        ? RED
        : cell.percent
          ? PERCENT
          : PLAIN
  return `<c r="${ref}" s="${style}"><v>${cell.number}</v></c>`
}

function sheetXml(sheet: Sheet): string {
  const rows = sheet.rows
    .map(
      (row, r) =>
        `<row r="${r + 1}">${row
          .map((cell, c) => cellXml(cell, `${columnName(c)}${r + 1}`))
          .join('')}</row>`,
    )
    .join('')
  const cols = (sheet.widths ?? [])
    .map(
      (w, i) =>
        `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`,
    )
    .join('')
  // The header row and the first column stay in view while scrolling.
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${rows}</sheetData></worksheet>`
}

/**
 * Sheet names as Excel allows them: at most 31 characters, none of : \ / ? *
 * [ ], no apostrophe first or last, not History, which Excel keeps for
 * itself, and no two the same.
 */
export function sheetNames(names: string[]): string[] {
  // Excel's own sheet, so taken from the start.
  const used = new Set<string>(['history'])
  return names.map((name) => {
    const clean =
      xmlSafe(name)
        .replace(/[:\\/?*[\]]/g, ' ')
        .replace(/^[\s']+|[\s']+$/g, '') || 'Checklist'
    const fit = (n: number) => cut(clean, n).replace(/[\s']+$/, '')
    let candidate = fit(31)
    for (let n = 2; used.has(candidate.toLowerCase()); n++) {
      const suffix = ` (${n})`
      candidate = fit(31 - suffix.length) + suffix
    }
    used.add(candidate.toLowerCase())
    return candidate
  })
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

/** The CRC-32 a zip file keeps for each file in it. */
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** A zip of `files`, stored without compression. */
function zip(files: { name: string; data: string }[]): Uint8Array {
  const encoder = new TextEncoder()
  const parts: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const file of files) {
    const name = encoder.encode(file.name)
    const data = encoder.encode(file.data)
    const crc = crc32(data)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint32(14, crc, true)
    local.setUint32(18, data.length, true)
    local.setUint32(22, data.length, true)
    local.setUint16(26, name.length, true)
    const entry = new DataView(new ArrayBuffer(46))
    entry.setUint32(0, 0x02014b50, true)
    entry.setUint16(4, 20, true)
    entry.setUint16(6, 20, true)
    entry.setUint32(16, crc, true)
    entry.setUint32(20, data.length, true)
    entry.setUint32(24, data.length, true)
    entry.setUint16(28, name.length, true)
    entry.setUint32(42, offset, true)
    parts.push(new Uint8Array(local.buffer), name, data)
    central.push(new Uint8Array(entry.buffer), name)
    offset += 30 + name.length + data.length
  }
  const size = central.reduce((n, x) => n + x.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, offset, true)
  const all = [...parts, ...central, new Uint8Array(end.buffer)]
  const out = new Uint8Array(all.reduce((n, x) => n + x.length, 0))
  let at = 0
  for (const x of all) {
    out.set(x, at)
    at += x.length
  }
  return out
}

/** An .xlsx workbook with one worksheet for each of `sheets`. */
export function makeXlsx(sheets: Sheet[]): Uint8Array {
  const names = sheetNames(sheets.map((s) => s.name))
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  const ns = 'http://schemas.openxmlformats.org'
  return zip([
    {
      name: '[Content_Types].xml',
      data: `${xml}<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
        .map(
          (_, i) =>
            `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
        )
        .join('')}</Types>`,
    },
    {
      name: '_rels/.rels',
      data: `${xml}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      name: 'xl/workbook.xml',
      data: `${xml}<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets>${names
        .map(
          (name, i) =>
            `<sheet name="${escape(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
        )
        .join('')}</sheets></workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: `${xml}<Relationships xmlns="${ns}/package/2006/relationships">${sheets
        .map(
          (_, i) =>
            `<Relationship Id="rId${i + 1}" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
        )
        .join(
          '',
        )}<Relationship Id="rId${sheets.length + 1}" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    { name: 'xl/styles.xml', data: STYLES },
    ...sheets.map((sheet, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: sheetXml(sheet),
    })),
  ])
}
