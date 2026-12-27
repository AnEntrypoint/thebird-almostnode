import { createSolidTransformPlugin } from "@opentui/solid/bun-plugin"

const [version, outfile] = process.argv.slice(2)

const absent = {
  name: "thebird-absent",
  setup(build) {
    build.onLoad({ filter: /plugin[/\\]src[/\\]runtime-modules\.ts$/ }, () => ({ contents: "export const resolveHostPackageRoots = () => []\nexport const loadRuntimeModules = () => ({})", loader: "js" }))
    build.onLoad({ filter: /[/\\]runtime-plugin-support\.bun\.ts$/ }, () => ({ contents: "", loader: "js" }))
  },
}

const result = await Bun.build({
  entrypoints: ["./src/thebird-tui.js"],
  tsconfig: "./tsconfig.json",
  plugins: [createSolidTransformPlugin(), absent],
  external: ["node-gyp"],
  format: "esm",
  minify: true,
  splitting: true,
  compile: {
    aot: true,
    aotAllowCodeFromDisk: true,
    autoloadBunfig: false,
    autoloadDotenv: false,
    autoloadTsconfig: true,
    autoloadPackageJson: true,
    target: "bun-linux-arm64",
    outfile,
    execArgv: ["--smol", `--user-agent=opencode/latest/${version}/cli`, "--use-system-ca", "--no-warnings", "--"],
  },
  define: {
    OPENCODE_VERSION: `'${version}'`,
    OPENCODE_CLI_NAME: "'opencode'",
    OPENCODE_CHANNEL: "'latest'",
    OPENCODE_ARTIFACT: "'cli'",
    OPENCODE_LIBC: "'glibc'",
    FFF_LIBC: "'gnu'",
    "process.env.OPENTUI_LIBC": "'glibc'",
  },
})
for (const log of result.logs) if (log.level !== "warning") console.error(String(log))
if (!result.success) process.exit(1)
