import type { gmail_v1 } from "@googleapis/gmail";
import { extractTextItems, getDocumentProxy } from "unpdf";
import { findCategory } from "./extractReceipt.js";
import { findDates } from "./parseDate.js";
import { findMoney } from "./parseMoney.js";
import type { ExtractedReceipt } from "./receiptTypes.js";

type Part = gmail_v1.Schema$MessagePart;

const MAX_PDF_BYTES = 10_000_000; // real statements are much smaller

export function findStatementPdfs(part: Part | undefined): Part[] {
  if (!part || part.mimeType?.toLowerCase() === "message/rfc822") return [];
  const isStatement =
    /gopay.*\.pdf$/i.test(part.filename ?? "") &&
    (part.body?.size ?? 0) <= MAX_PDF_BYTES &&
    (part.body?.data || part.body?.attachmentId);
  return [...(isStatement ? [part] : []), ...(part.parts ?? []).flatMap(findStatementPdfs)];
}

// A piece of text in the PDF. y goes up, as always in a PDF.
type Piece = { text: string; x: number; y: number; width: number; size: number };
type Line = { y: number; size: number; pieces: Piece[] };

// Returns only the expenses: top-ups, cashbacks and other money in are left out.
// Returns null when this PDF is not a GoPay statement.
export async function readGopayStatement(pdf: Buffer): Promise<ExtractedReceipt[] | null> {
  const document = await getDocumentProxy(new Uint8Array(pdf));
  try {
    const { items } = await extractTextItems(document);
    const pages = items.map((page) =>
      toLines(
        page
          .filter((item) => item.str.trim())
          .map(({ str, x, y, width, fontSize }) => ({ text: str, x, y, width, size: fontSize })),
      ),
    );

    let columns: number[] | null = null;
    const rows: string[][] = [];
    for (const lines of pages) {
      const header = lines.findIndex((line) => findColumns(line));
      // A page without its own header has the same columns as the page before.
      if (header >= 0) columns = findColumns(lines[header]);
      if (columns) rows.push(...readRows(lines.slice(header + 1), columns));
    }
    if (!columns) return null;
    if (rows.length === 0) throw new Error("GoPay statement has no readable rows");
    return rows.filter((row) => !isMoneyIn(row)).map(toExtracted);
  } finally {
    await document.loadingTask.destroy();
  }
}

function toLines(pieces: Piece[]): Line[] {
  const lines: Line[] = [];
  for (const piece of pieces.sort((a, b) => b.y - a.y)) {
    const line = lines.at(-1);
    if (line && line.y - piece.y < piece.size * 0.5) line.pieces.push(piece);
    else lines.push({ y: piece.y, size: piece.size, pieces: [piece] });
  }
  return lines;
}

// Joins the pieces from left to right. The PDF can split a word anywhere, so only a real gap is a space.
function joinPieces(pieces: Piece[]) {
  let text = "";
  let end = -Infinity;
  for (const piece of pieces.sort((a, b) => a.x - b.x)) {
    if (text && piece.x - end > piece.size * 0.15) text += " ";
    text += piece.text;
    end = piece.x + piece.width;
  }
  return text.replace(/\s+/g, " ").trim();
}

const HEADER = /^Tanggal Transaksi ID transaksi Metode pembayaran Jumlah$/i;

// Returns where each of the five columns starts, or null when this line is not the table header.
function findColumns(line: Line): number[] | null {
  if (!HEADER.test(joinPieces(line.pieces))) return null;
  // The gap between two columns is much bigger than a space.
  const starts: number[] = [];
  let end = -Infinity;
  for (const piece of line.pieces) {
    if (piece.x - end > piece.size) starts.push(piece.x);
    end = piece.x + piece.width;
  }
  return starts.length === 5 ? starts : null;
}

// Returns the text of the five cells of each row.
function readRows(lines: Line[], columns: number[]): string[][] {
  const rows: string[][][] = []; // row, column, lines of text
  let previous: Line | null = null;
  for (const line of lines) {
    const cells: Piece[][] = columns.map(() => []);
    for (const piece of line.pieces) cells[findColumn(piece, columns)].push(piece);
    const texts = cells.map(joinPieces);

    if (/^\d{1,2}\/\d{1,2}\/\d{4}\b/.test(texts[0])) {
      rows.push(texts.map((text) => [text]));
    } else if (previous && previous.y - line.y < line.size * 2.2) {
      // The rest of a long text. Anything further away, such as the page footer, is not in the row.
      rows.at(-1)?.forEach((cell, index) => cell.push(texts[index]));
    } else {
      previous = null;
      continue;
    }
    previous = line;
  }
  return rows.map((cells) =>
    // A long ID is cut in two, so it gets no space.
    cells.map((cell, index) => cell.filter(Boolean).join(index === 2 ? "" : " ")),
  );
}

function findColumn(piece: Piece, columns: number[]) {
  // Amounts are aligned to the right, so a big one starts a little before its header.
  const margin = (columns[4] - columns[3]) * 0.15;
  const index = columns.findLastIndex((start, column) => piece.x >= start - (column === 4 ? margin : piece.size / 2));
  return Math.max(index, 0);
}

const readAmount = (amount: string) => findMoney(amount.replace(/^[-+−–]\s*/, ""))[0];

// Only an expense has a minus. An amount without any number stays, so you can check it.
function isMoneyIn([, name, , , amount]: string[]) {
  const hasMinus = /^[-−–]/.test(amount);
  // A cashback can be in coins instead of rupiah. A shop can have the word in its name too.
  if (/\bcash ?back\b/i.test(name)) return !hasMinus || !readAmount(amount);
  return !hasMinus && /\d/.test(amount);
}

function toExtracted([date, name, id, method, amount]: string[]): ExtractedReceipt {
  const money = readAmount(amount);
  // "Solaria, Plaza Slipi Jaya 2": without the place, all branches are the same shop.
  const [merchant, ...place] = name.split(",");
  const ref = id.replace(/\s/g, "");

  return {
    merchant: merchant.trim() || null,
    description: place.join(",").trim() || null,
    amount: money?.amount ?? null,
    currency: money?.currency ?? null,
    date: findDates(date, true)[0]?.readings[0] ?? null,
    category: /^(?:transfer|kirim|tarik tunai)\b/i.test(name) ? "TRANSFER" : findCategory([merchant]),
    transactionRef: /^[\w-]{8,}$/.test(ref) ? ref : null,
    paymentMethod: method || "GoPay",
    items: null,
    flags: [],
    skipReason: null,
  };
}
