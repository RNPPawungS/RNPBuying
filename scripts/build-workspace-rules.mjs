import { build } from "vite";
import { writeFile } from "node:fs/promises";

await build({
  configFile: false,
  publicDir: false,
  build: {
    ssr: "resources/server/run.ts",
    target: "node22",
    outDir: "bootstrap/workspace",
    emptyOutDir: true,
    rollupOptions: { output: {entryFileNames: "rules.mjs"} },
  },
});
// PHP-FPM also works when appuser's Node installation is outside its PATH.
await writeFile("bootstrap/workspace/node-path", process.execPath);

