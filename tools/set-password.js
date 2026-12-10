/* Set (or reset) the admin portal password.
   Usage:  node tools/set-password.js     (or: npm run set-password)
   The password is never stored – only a salted scrypt hash in data/admin.json. */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const readline = require("readline");

const AUTH_FILE = path.join(__dirname, "..", "data", "admin.json");

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    rl._writeToOutput = (s) => { if (!muted) rl.output.write(s); else if (s.includes("\n")) rl.output.write("\n"); };
    rl.question(question, (answer) => { rl.close(); resolve(answer); });
    muted = true;
  });
}

(async () => {
  console.log("Set the admin password for DJ Electronic's Satara (minimum 8 characters).");
  const a = await askHidden("New password: ");
  const b = await askHidden("Repeat password: ");
  if (a !== b) { console.error("Passwords do not match. Nothing changed."); process.exit(1); }
  if (a.length < 8) { console.error("Password must be at least 8 characters. Nothing changed."); process.exit(1); }
  const salt = crypto.randomBytes(16);
  const record = { salt: salt.toString("hex"), hash: crypto.scryptSync(a, salt, 64).toString("hex"), updated: new Date().toISOString() };
  fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true });
  fs.writeFileSync(AUTH_FILE, JSON.stringify(record, null, 2));
  console.log("Admin password saved. (Restart is not needed.)");
})();
