import { readFile } from "node:fs/promises";
import { createClient, defaultTo, exitWith, from } from "../src/lib/config.js";

const prawnwire = createClient();

// Bytes are encoded to base64 for you. A string is sent as it is, so pass base64 text if you encode yourself.
const report = Buffer.from("name,plan\nGrace Example,pro\nLinus Example,free\n");

// Any file works the same way: attachments can also come straight from disk.
const manifest = await readFile(new URL("../package.json", import.meta.url));

try {
  const sent = await prawnwire.emails.send({
    from: from(),
    to: defaultTo(),
    subject: "Your report",
    text: "The report and the manifest are attached.",
    attachments: [
      { filename: "report.csv", content: report, contentType: "text/csv" },
      { filename: "package.json", content: manifest, contentType: "application/json" },
    ],
    tag: "with-attachments",
  });
  console.log("Queued message", sent.messageId);
} catch (error) {
  exitWith(error);
}
