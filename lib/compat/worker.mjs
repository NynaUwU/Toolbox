// Converte JavaScript atual para o Chromium 66 (Babel). "await" solto no módulo (Chromium 89) vai para dentro de uma função.
import { parentPort } from "node:worker_threads";
import { createRequire } from "node:module";
const Babel = createRequire(import.meta.url)("./babel.min.cjs");

const looseAwait = ({ types: t }) => ({
  visitor: {
    Program: { exit(program) {
      let found = false;
      program.traverse({ Function(p) { p.skip(); }, AwaitExpression() { found = true; }, ForOfStatement(p) { if (p.node.await) found = true; } });
      if (!found || program.node.body.some(n => t.isExportDeclaration(n))) return;
      const imports = program.node.body.filter(n => t.isImportDeclaration(n)), rest = program.node.body.filter(n => !t.isImportDeclaration(n));
      program.node.body = [...imports, t.expressionStatement(t.callExpression(t.arrowFunctionExpression([], t.blockStatement(rest), true), []))];
    } },
  },
});
const run = (code, sourceType) => Babel.transform(code, { presets: [["env", { targets: { chrome: "66" }, modules: false, bugfixes: true }]], plugins: [looseAwait],
  sourceType, babelrc: false, configFile: false, compact: code.length > 3e5, comments: false }).code;

parentPort.on("message", ({ id, code, module }) => {
  try { parentPort.postMessage({ id, code: run(code, module === null ? "unambiguous" : module ? "module" : "script") }); }
  catch (e) { parentPort.postMessage({ id, error: String(e.message).split("\n")[0] }); }
});
