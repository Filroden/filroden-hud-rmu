import { copyFiles } from "./copy.mjs";
import fs from "fs";
import path from "path";

/*
 * Builds dist/, the folder the release workflow zips.
 *
 * Only what the module ships is copied: the files and folders below are listed explicitly,
 * rather than copying the whole repo and listing what to leave out. Anything else in the
 * working copy (local notes, tooling, scratch files) can never reach a release, whatever it
 * is called, and nothing private has to be named here.
 */
const DIST = "./dist";

/** Files at the repo root that the module ships. */
const SHIPPED_FILES = ["module.json", "main.js", "README.md", "VERSION.md", "LICENSE.md"];

/** Folders the module ships, copied with their structure. */
const SHIPPED_FOLDERS = ["src", "styles", "languages", "templates", "assets"];

/** File types copied from the shipped folders. */
const SHIPPED_EXTENSIONS = ["js", "json", "css", "hbs", "svg", "md", "html", "woff2", "txt"];

/** Copies each shipped root file that exists. */
function copyRootFiles() {
    for (const file of SHIPPED_FILES) {
        if (fs.existsSync(file)) fs.copyFileSync(file, path.join(DIST, file));
    }
}

/** Copies each shipped folder that exists. */
async function copyFolders() {
    for (const folder of SHIPPED_FOLDERS) {
        if (fs.existsSync(folder)) await copyFiles(folder, path.join(DIST, folder), SHIPPED_EXTENSIONS);
    }
}

async function pack() {
    fs.rmSync(DIST, { recursive: true, force: true });
    fs.mkdirSync(DIST, { recursive: true });
    copyRootFiles();
    await copyFolders();
}

pack()
    .then(() => {
        console.log("File copy operation completed successfully!");
    })
    .catch((error) => {
        console.error("Error during file copy operation:", error);
        process.exit(1);
    });
