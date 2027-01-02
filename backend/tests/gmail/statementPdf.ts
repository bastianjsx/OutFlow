// Makes a PDF with the same layout as the GoPay e-statement. Everything in it is made up.
export type Row = { date: string; time?: string; name: string[]; id: string[]; amount: string };

export const food: Row = { date: "31/12/2026", name: ["Reddog, Jl. Contoh Raya"], id: ["13202612311205154TAbc", "D1efgID"], amount: "-Rp51.200" };
export const wrapped: Row = { date: "28/12/2026", name: ["Solaria, Urban Hub Contoh Stand", "Alone"], id: ["1220261228014940Mabcd", "pQrStUID"], amount: "-Rp43.500" };
const parking = (date: string, id: string): Row => ({ date, name: ["Jati Mulya"], id: [id, "FabC5hID"], amount: "-Rp2.000" });
export const topUp: Row = { date: "25/12/2026", name: ["GoPay top up"], id: ["1120261225113023JAbc", "6OBo9QID"], amount: "Rp200.000" };
const received: Row = { date: "24/12/2026", name: ["Transfer dari Budi"], id: ["1120261224113023JAbc", "7OBo9QID"], amount: "Rp10.000.000" };
export const allRows = [
  [food, wrapped, parking("26/12/2026", "0620261226032630UA")],
  [parking("26/12/2026", "0620261226092630UB"), topUp, received],
];

const X = { date: 15, name: 140, id: 428, icon: 620, method: 645, amountEnd: 945 };
const SIZE = 14;

export function statementPdf(pages: Row[][], title = "E-statement") {
  return toPdf(
    pages.map((rows, index) => {
      const texts: [x: number, y: number, text: string][] = [
        [150, 1350, title],
        [300, 1350, `Halaman ${index + 1} dari ${pages.length}`],
        [540, 1350, "Periode transaksi : 1 Desember 2026 - 31 Desember 2026"],
        [700, 1235, "Rp1.110.000"],
      ];
      if (title === "E-statement") {
        const names = ["Tanggal", "Transaksi", "ID transaksi", "Metode pembayaran", "Jumlah"];
        [X.date, X.name, X.id, 620, 831].forEach((x, column) => texts.push([x, 1130, names[column]]));
      }
      let y = 1080;
      for (const row of rows) {
        texts.push([X.date, y, row.date], [X.date, y - 19, row.time ?? "19:24"]);
        row.name.forEach((text, line) => texts.push([X.name, y - 19 * line, text]));
        row.id.forEach((text, line) => texts.push([X.id, y - 19 * line, text]));
        texts.push([X.method, y, "GoPay Saldo"], [X.amountEnd - row.amount.length * 7.5, y, row.amount]);
        y -= 75;
      }
      texts.push([450, y - 10, "gopay"]); // the footer
      return texts;
    }),
  );
}

function toPdf(pages: [number, number, string][][]) {
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}]>>`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  pages.forEach((texts, index) => {
    const content = texts
      .map(([x, y, text]) => `BT /F1 ${SIZE} Tf ${x} ${y} Td (${text.replace(/[()\\]/g, "\\$&")}) Tj ET`)
      .join("\n");
    objects.push(
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 1000 1414]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + index * 2} 0 R>>`,
      `<</Length ${content.length}>>\nstream\n${content}\nendstream`,
    );
  });
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return String(offset).padStart(10, "0");
  });
  const start = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${o} 00000 n \n`).join("")}`;
  pdf += `trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`;
  return Buffer.from(pdf, "latin1");
}
