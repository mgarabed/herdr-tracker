// Links the mod into Herdr and reloads it there on every save. Stop with ctrl-c; the link stays.
// Herdr doesn't see saves through a link, but it does see the link itself being touched.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../mods/herdr-tracker", import.meta.url));
const home = process.env.HERDR_APP_HOME || path.join(os.homedir(), ".config", "herdr-app");
const link = path.join(home, "mods", "herdr-tracker");
const WRITTEN_BY_HERDR = /\.d\.ts$|^jsconfig\.json$/;

const found = fs.lstatSync(link, { throwIfNoEntry: false });
if (!found) fs.symlinkSync(source, link, "dir");
else if (!found.isSymbolicLink() || path.resolve(path.dirname(link), fs.readlinkSync(link)) !== source) {
  console.error(`${link} already exists and isn't a link to this repository. Move it away first.`);
  process.exit(1);
}

const touch = () => fs.lutimesSync(link, new Date(), new Date());
let timer;
fs.watch(source, { recursive: true }, (_event, file) => {
  if (file && WRITTEN_BY_HERDR.test(file)) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    touch();
    console.log(`${new Date().toLocaleTimeString()} reloaded (${file})`);
  }, 150);
});
touch();
console.log(`Linked ${link}\nWatching ${source}`);
