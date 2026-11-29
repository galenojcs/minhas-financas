// Roda os testes das contas (tests.js) no Node, sem navegador: é o que o
// GitHub faz a cada envio (.github/workflows/testes.yml). Os testes do banco
// (IndexedDB) e o teste das telas só rodam no navegador.
// Uso: node tests/run-node.mjs
await import('./tests.js');
const { total, failed } = globalThis.testResults;
for (const f of failed) console.error(`✗ ${f.name}\n    ${f.error}`);
console.log(failed.length ? `❌ ${failed.length} de ${total} testes falharam` : `✅ Todos os ${total} testes passaram`);
process.exit(failed.length ? 1 : 0);
