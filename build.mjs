import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";

const outputDirectory = new URL("./dist/", import.meta.url);
await mkdir(new URL("vendor/", outputDirectory), { recursive: true });

for (const file of ["callback.html", "goodcoin.js", "goodcoin-config.json"]) {
  await copyFile(new URL(`./${file}`, import.meta.url), new URL(file, outputDirectory));
}

// Browsers cache .js for hours, so the script URL changes whenever its content does.
const scriptHash = createHash("sha256")
  .update(await readFile(new URL("./goodcoin.js", import.meta.url)))
  .digest("hex")
  .slice(0, 12);
for (const file of ["index.html", "goodcoin.html"]) {
  const html = await readFile(new URL(`./${file}`, import.meta.url), "utf8");
  await writeFile(
    new URL(file, outputDirectory),
    html.replace('src="goodcoin.js"', `src="goodcoin.js?v=${scriptHash}"`),
  );
}

await copyFile(
  new URL("./node_modules/ethers/dist/ethers.umd.min.js", import.meta.url),
  new URL("vendor/ethers.umd.min.js", outputDirectory),
);

await writeFile(new URL("_redirects", outputDirectory), "/ /index.html 200\n");
