import type { gmail_v1 } from "@googleapis/gmail";
import { convert, type HtmlToTextOptions } from "html-to-text";

export type DecodedEmail = {
  senderName: string | null;
  senderAddress: string;
  subject: string;
  receivedAt: Date;
  text: string;
  hasReceiptAttachment: boolean; // a PDF or image that may contain the details
};

type Part = gmail_v1.Schema$MessagePart;

const MAX_TEXT_LENGTH = 100_000;

export function decodeMessage(message: gmail_v1.Schema$Message): DecodedEmail {
  if (!message.payload) throw new Error("Message has no content");

  const found = { plain: [] as string[], html: [] as string[], hasReceiptAttachment: false };
  readPart(message.payload, found);

  // HTML first: the plain version is often only "open this email in a browser".
  const text = clean(htmlToText(found.html.join("\n"))) || clean(found.plain.join("\n"));

  return {
    ...parseSender(header(message.payload, "From")),
    subject: clean(decodeEntities(decodeHeader(header(message.payload, "Subject")))),
    receivedAt: new Date(Number(message.internalDate)),
    text,
    hasReceiptAttachment: found.hasReceiptAttachment,
  };
}

// Some shops send HTML codes in the subject, such as "Domino&#x27;s". A "<" is not a tag there.
function decodeEntities(subject: string) {
  return convert(subject.replaceAll("<", "&lt;"), { wordwrap: false });
}

function readPart(
  part: Part,
  found: { plain: string[]; html: string[]; hasReceiptAttachment: boolean },
) {
  const type = (part.mimeType ?? "").toLowerCase();
  if (type === "message/rfc822") return; // another email attached to this one

  if (part.filename) {
    // Small pictures inside the email, such as logos, are "inline" and do not count.
    const isInline = /^\s*inline/i.test(header(part, "Content-Disposition"));
    if (type === "application/pdf" || (type.startsWith("image/") && !isInline)) {
      found.hasReceiptAttachment = true;
    }
    return;
  }

  if (part.body?.data) {
    if (type === "text/plain") found.plain.push(decodeBody(part));
    if (type === "text/html") found.html.push(decodeBody(part));
  }
  for (const child of part.parts ?? []) readPart(child, found);
}

function decodeBody(part: Part) {
  const bytes = Buffer.from(part.body?.data ?? "", "base64url");
  const charset = /charset="?([^";\s]+)/i.exec(header(part, "Content-Type"))?.[1] ?? "utf-8";
  return decodeBytes(bytes, charset);
}

function decodeBytes(bytes: Buffer, charset: string) {
  try {
    // Text in another character set is almost never valid UTF-8, so UTF-8 is a safe first try.
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder(charset).decode(bytes);
    } catch {
      return new TextDecoder("windows-1252").decode(bytes); // unknown character set name
    }
  }
}

function header(part: Part, name: string) {
  const match = part.headers?.find((item) => item.name?.toLowerCase() === name.toLowerCase());
  return match?.value ?? "";
}

// Headers can contain encoded words, such as =?UTF-8?B?U3RydWs=?=
function decodeHeader(value: string) {
  return value
    .replace(/(\?=)\s+(=\?)/g, "$1$2")
    .replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, (_all, charset, encoding, content) => {
      const bytes =
        encoding.toUpperCase() === "B"
          ? Buffer.from(content, "base64")
          : Buffer.from(
              content
                .replaceAll("_", " ")
                .replace(/=([0-9A-F]{2})/gi, (_hex: string, code: string) =>
                  String.fromCharCode(parseInt(code, 16)),
                ),
              "latin1",
            );
      return decodeBytes(bytes, charset);
    });
}

function parseSender(raw: string) {
  const value = clean(decodeHeader(raw));
  const match = /^(.*)<([^<>]*)>$/.exec(value);
  if (!match) return { senderName: null, senderAddress: value };
  return {
    senderName: match[1].trim().replace(/^"|"$/g, "").trim() || null,
    senderAddress: match[2].trim(),
  };
}

// Keeps table cells apart with a tab and puts each table row on its own line.
const htmlOptions: HtmlToTextOptions = {
  wordwrap: false,
  // Real receipts are much smaller. A bigger limit lets one strange email block the server.
  limits: { maxInputLength: 500_000, maxDepth: 200 },
  formatters: {
    cell: (element, walk, builder) => {
      walk(element.children, builder);
      builder.addLiteral("\t");
    },
    row: (element, walk, builder) => {
      builder.openBlock({ leadingLineBreaks: 1 });
      walk(element.children, builder);
      builder.closeBlock({ trailingLineBreaks: 1 });
    },
  },
  selectors: [
    { selector: "img", format: "skip" }, // never loads images
    { selector: "a", options: { ignoreHref: true } },
    { selector: "td", format: "cell" },
    { selector: "th", format: "cell" },
    { selector: "tr", format: "row" },
    ...["h1", "h2", "h3", "h4", "h5", "h6"].map((selector) => ({
      selector,
      options: { uppercase: false },
    })),
  ],
};

function htmlToText(html: string) {
  return html ? convert(html, htmlOptions) : "";
}

function clean(text: string) {
  return text
    .slice(0, MAX_TEXT_LENGTH)
    .replace(/[\0\u200B-\u200D\u2060\uFEFF\u00AD]/g, "") // invisible characters
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) =>
      line
        .replace(/[^\S\t]+/g, " ")
        .replace(/ ?\t[\t ]*/g, "\t")
        .trim(),
    )
    .filter(Boolean)
    .join("\n");
}
