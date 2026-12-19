# MyStage (Palco) — guia do projeto

App de cifras offline para performance ao vivo. React em arquivo único, build com esbuild, publicado no GitHub Pages. Responder sempre em **português**.

## O que é
Visualizador de cifras para tocar ao vivo: biblioteca de álbuns/favoritos/busca, transpor (tom) e capotraste, rolagem automática, diagramas de acorde (pestana em barra + número dos dedos, setas para alternar posições), modo Karaokê (letra sincronizada), afinador (agulha longa + afinações alternativas), metrônomo, biblioteca de acordes, setlists (2 partes + tempo), apresentação ao vivo (cronômetro + ranking), gravação de áudio/vídeo com biblioteca de mídias (IndexedDB), importar (colar UG/CifraClub, PDF do CifraClub, link .txt público), backup/restaurar. PWA, 100% offline.

## Estrutura
- `src/Palco.jsx` — o app inteiro (um componente grande `Palco()` + estilos inline no objeto `S` + componentes auxiliares como `Tuner`, `Metronome`, `ChordDiagram`). É aqui que quase toda edição acontece.
- `build.mjs` — empacota `src/main.jsx` num único HTML. Gera `index.html` (raiz, é o que o GitHub Pages publica) e `dist/index.html`. Injeta `__BUILD__` com a data/hora **local** (carimbo de versão mostrado no rodapé da home).
- `.gitignore` — protege cifras com direitos autorais: `tools/*.txt`, `tools/*.json` nunca vão pro repo.
- `tools/` — scripts auxiliares (ex.: `align_lyrics.py`); dados de teste (.txt/.json) ficam gitignored.

## Comandos
- `npm run dev` — build + servidor local em http://localhost:8000 (observa `src/`). localhost permite microfone/câmera.
- `npm run build` — gera os HTML de produção.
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
