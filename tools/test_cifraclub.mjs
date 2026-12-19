// Mostra o resultado da limpeza do CifraClub para um texto local (gitignored).
// Usa o código real do app (src/lib/parser.js). Uso: node tools/test_cifraclub.mjs arquivo.txt
// Para testes automáticos com exemplos inventados, use: npm test
import { readFileSync } from "fs";
import { cleanCifraClub, cleanCifraClubText } from "../src/lib/parser.js";

const fname = process.argv[2] || "oceans.txt";
const raw = readFileSync(new URL("./" + fname, import.meta.url), "utf8");
const out = fname.includes("alive") ? cleanCifraClubText(raw) : cleanCifraClub(raw);
console.log("===== CIFRA LIMPA =====");
console.log(out);
console.log("===== FIM (" + out.split("\n").length + " linhas) =====");
