# MyStage (Palco) — guia do projeto

App de cifras offline para performance ao vivo. React em arquivo único, build com esbuild, publicado no GitHub Pages. Responder sempre em **português**.

## O que é
Visualizador de cifras para tocar ao vivo: biblioteca de álbuns/favoritos/busca, transpor (tom) e capotraste, rolagem automática, diagramas de acorde (pestana em barra + número dos dedos, setas para alternar posições), modo Karaokê (letra sincronizada), afinador (agulha longa + afinações alternativas), metrônomo, biblioteca de acordes, setlists (2 partes + tempo), apresentação ao vivo (cronômetro + ranking), gravação de áudio/vídeo com biblioteca de mídias (IndexedDB), importar (colar UG/CifraClub, PDF do CifraClub, link .txt público), backup/restaurar. PWA, 100% offline.

## Estrutura
- `src/Palco.jsx` — componente principal `Palco()` (telas, estado, navegação). Ainda é grande; é onde a maior parte da UI vive.
- `src/lib/` — lógica sem interface: `theme.js` (cores `C`, fontes, CSS e estilos `S`), `library.js` (formato dos dados e migração), `storage.js` (localStorage/IndexedDB), `parser.js` (importação UG/CifraClub/PDF e classificação de linhas), `music.js` (transpor, diagramas, modo jogo), `pitch.js` (afinador), `format.js`, `config.js`, `sample.js`, `usage.js` (estatísticas de uso do mês, só no aparelho), `band.js` (acervo da banda: montar/juntar), `google.js` (login Google, Drive e Picker; escopo `drive.file`; preencher `GOOGLE` com os dados do projeto MyStage no Google Cloud).
- `src/components/` — `Tuner`, `Metronome`, `ChordDiagram`/`ChordPopover`, `Wordmark`, `render.jsx` (render de linhas de cifra/karaokê).
- `tests/` — testes com `node:test` (importador e migração). Exemplos inventados, nunca cifras reais.
- **Dados (v2):** cada música tem `id` próprio. Favoritos, ajustes (`settings[id]`), setlists (`{ s: id }`) e sessões (`sid`) apontam para o id, não para a posição. Dados v1 (`"albumId:posição"`) migram sozinhos na abertura; a cópia antiga fica em `palco:library:v1-backup`.
- Plano de profissionalização (etapas, decisões): doc "MyStage — briefing de profissionalização" nos artefatos do usuário.
- `build.mjs` — empacota `src/main.jsx` num único HTML. Gera `index.html` (raiz, é o que o GitHub Pages publica) e `dist/index.html`. Injeta `__BUILD__` com a data/hora **local** (carimbo de versão mostrado no rodapé da home).
- `.gitignore` — protege cifras com direitos autorais: `tools/*.txt`, `tools/*.json` nunca vão pro repo.
- `tools/` — scripts auxiliares (ex.: `align_lyrics.py`); dados de teste (.txt/.json) ficam gitignored.

## Comandos
- `npm run dev` — build + servidor local em http://localhost:8000 (observa `src/`). localhost permite microfone/câmera.
- `npm run build` — gera os HTML de produção.
- `npm test` — roda os testes (`tests/*.test.js`). Rodar antes de cada commit.
- Dados do usuário (álbuns, setlists, sessões, mídias) ficam no **localStorage/IndexedDB do aparelho**, não no repo. Trocar de aparelho = Backup/Restaurar.

## Publicar (GitHub Pages)
- Repositório: `andersonlima-bigboss/Palco` (branch `main`, raiz). Site: https://andersonlima-bigboss.github.io/Palco/
- **IMPORTANTE — conta certa:** publicar como **`andersonlima-bigboss`**. O `gh` também tem a conta `Bigbossbr84`, que **não tem permissão** (push dá 403). Antes de dar push: `gh auth switch -u andersonlima-bigboss`.
- Fluxo: `npm run build` → `git add -A` → commit → `git push origin main`. O Pages reconstrói em ~1-2 min.
- Cache do celular: se não atualizar, abrir com `?v=<n>` ou usar o botão **↻ Atualizar** na home (recarrega burlando o cache). O rodapé mostra a versão (data/hora local).

## Regras do projeto
- **Nunca** commitar texto de cifra com direitos autorais (só scripts). Nada de scraper automático de Ultimate-Guitar/CifraClub — só paste/PDF/link manual (o usuário é responsável pelas próprias cifras).
- Só publicar quando o usuário pedir ("pode publicar"/"pode subir").
- Mic/câmera só funcionam em https (site publicado) ou localhost, não em `file://`.
- Atribuição de commit no fim da mensagem: `Co-Authored-By: Claude <noreply@anthropic.com>`.
