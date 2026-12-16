# Vendored dependencies

This directory carries the runtime dependencies of the Host half so that a
Git installation needs no package-manager downloads and no install scripts.
Each package keeps its own `LICENSE` and `package.json`.

| Directory | Package | Version | License | Upstream |
| --- | --- | --- | --- | --- |
| `ssh2/` | `ssh2` | 1.17.0 | MIT | https://github.com/mscdex/ssh2 |
| `asn1/` | `asn1` | 0.2.6 | MIT | https://github.com/joyent/node-asn1 |
| `bcrypt-pbkdf/` | `bcrypt-pbkdf` | 1.0.2 | BSD-3-Clause | https://github.com/joyent/node-bcrypt-pbkdf |
| `tweetnacl/` | `tweetnacl` | 0.14.5 | Unlicense | https://github.com/dchest/tweetnacl-js |
| `safer-buffer/` | `safer-buffer` | 2.1.2 | MIT | https://github.com/ChALkeR/safer-buffer |

## Local modifications

Only CommonJS `require()` paths were rewritten so that packages resolve inside
this directory instead of a `node_modules` tree:

- `ssh2/lib/keygen.js`, `ssh2/lib/protocol/kex.js`,
  `ssh2/lib/protocol/keyParser.js`, and `ssh2/lib/protocol/utils.js` point at
  `asn1` and `bcrypt-pbkdf` with relative paths.
- `asn1/lib/ber/reader.js` and `asn1/lib/ber/writer.js` point at
  `safer-buffer` with a relative path.
- `bcrypt-pbkdf/index.js` points at `tweetnacl` with a relative path.

No upstream source code was changed. `ssh2` still tries the optional native
`cpu-features` and `sshcrypto.node` add-ons inside `try` blocks; when they are
absent it uses its standard JavaScript fallback (the same configuration as the
previous `node_modules` copy, which also had no native add-ons).
