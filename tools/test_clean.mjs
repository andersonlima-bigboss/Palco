// Mostra o resultado da limpeza do Ultimate Guitar para um texto local (gitignored).
// Usa o código real do app (src/lib/parser.js). Uso: node tools/test_clean.mjs arquivo.txt
// Para testes automáticos com exemplos inventados, use: npm test
import { readFileSync } from "fs";
import { cleanUGSong, ugTitle } from "../src/lib/parser.js";

const raw = readFileSync(new URL("./" + (process.argv[2] || "down.txt"), import.meta.url), "utf8");
const out = cleanUGSong(raw);
console.log("TÍTULO DETECTADO:", JSON.stringify(ugTitle(raw)));
console.log("===== CIFRA LIMPA =====");
console.log(out);
console.log("===== FIM (" + out.split("\n").length + " linhas) =====");
