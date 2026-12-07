// Behavioral traceability regressions. Every fixture is synthetic.
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { dirname, join, resolve, basename } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
const dir = dirname(fileURLToPath(import.meta.url));
const fixtures = JSON.parse(readFileSync(join(dir,"examples/trace-edge-cases.json"),"utf8"));
const folder = mkdtempSync(join(tmpdir(),"outsystems-trace-tests-"));
let failed=0;
try {
  for (const c of fixtures.cases) {
    const data=JSON.parse(JSON.stringify(Object.prototype.hasOwnProperty.call(c,"data") ? c.data : fixtures.base));
    for (const patch of c.patches) {
      let target=data;
      for (const key of patch.path.slice(0,-1)) target=target[key];
      const key=patch.path.at(-1);
      if (patch.delete) delete target[key]; else target[key]=patch.value;
    }
    const file=join(folder,"input.json");writeFileSync(file,JSON.stringify(data));
    const r=spawnSync(process.execPath,[join(dir,"check-traceability.mjs"),file,...(c.args||[]),"--json"],{encoding:"utf8",timeout:10000});
    let ok=r.status===c.exit;
    if (c.exit===2) ok=ok && !!r.stderr.trim() && !r.stderr.includes("TypeError:");
    else { try { ok=ok && Array.isArray(JSON.parse(r.stdout).findings); } catch { ok=false; } }
    if(!ok) failed++;
    console.log(`${ok?"PASS":"FAIL"} ${c.name}${ok?"":`: expected ${c.exit}, got ${r.status}; ${r.stdout}${r.stderr}`}`);
  }
} finally {
  const target=resolve(folder);
  assert.equal(dirname(target),resolve(tmpdir()));
  assert.ok(basename(target).startsWith("outsystems-trace-tests-"));
  rmSync(target,{recursive:true,force:true});
}
console.log(`${fixtures.cases.length} edge cases, ${failed} failed`);
process.exit(failed?1:0);
