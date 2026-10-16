# ConfereFlow sob `/app/confereflow/` — fase de revisão

Esta integração é **exclusivamente demonstrativa**, com dados fictícios armazenados no navegador. O aplicativo compartilha a origem de segurança de `focoemgestao.online` quando a rota for ativada. Não usar dados reais de clientes nem tratar esta estrutura como hospedagem SaaS com isolamento de usuários.

## Builds independentes

| Destino | Comando | Saída | Base do Vite |
| --- | --- | --- | --- |
| GitHub Pages atual | `GITHUB_PAGES=true npm run build` | `dist` | `/confere-flow/` |
| Cloudflare Pages separado | `npm run build:cloudflare` | `dist-cloudflare` | `/app/confereflow/` |

O segundo build mantém a árvore `/app/confereflow/` dentro da saída do Pages. O manifesto usa URLs relativas e o Service Worker é registrado com o escopo dessa rota. O arquivo `404.html` na raiz da saída evita a resposta SPA implícita para arquivos ausentes; `_headers` requer revalidação para HTML e Service Worker e cache longo apenas para assets com hash. O Worker aplica a mesma política na rota pública, remove `Set-Cookie` e envia à origem apenas `Accept` e cabeçalhos de validação/faixa. Nunca encaminha `Cookie` ou `Authorization` do site institucional.

O roteador em `worker/` contém uma origem Pages fixa em `wrangler.jsonc`. Sua configuração não contém `routes`; publicar o Worker em `workers.dev` não vincula o domínio oficial. O alvo é o mesmo caminho `/app/confereflow/`, sem reescrita. O Worker devolve o status da origem, inclusive 404, e bloqueia redirecionamentos externos. Para o futuro vínculo, restringir o padrão da rota a `focoemgestao.online/app/confereflow/*`; o caminho sem barra final exigirá regra exata adicional ou link canônico com barra.

## Prévia isolada no painel, após revisar o PR

1. Cloudflare **Workers & Pages → Create → Pages → Connect to Git**. Autorize o repositório privado `Matheusroc/confere-flow`. Crie um projeto novo chamado `confereflow-focoemgestao` (se o nome já estiver ocupado, altere `APP_ORIGIN` no código e refaça a revisão antes de testar).
2. Selecione a branch de revisão `feature/cloudflare-path-integration` como branch de produção **somente deste novo projeto Pages**. Configure root directory vazio/raiz do repositório, framework preset `None`, comando `npm run build:cloudflare`, output `dist-cloudflare`, Node.js 22. Não use o projeto Pages do site institucional nem o domínio personalizado.
3. Aguarde o deploy. Valide `https://confereflow-focoemgestao.pages.dev/app/confereflow/`, `.../manifest.webmanifest`, `.../service-worker.js` e o 404 de `.../assets/inexistente.js`. A página raiz do novo projeto deve ser 404.
4. Para testar também o roteador, publique manualmente o Worker de `worker/wrangler.jsonc` em seu subdomínio `workers.dev` (por exemplo, `npx wrangler deploy --config worker/wrangler.jsonc` após autenticação na conta). Confirme que `APP_ORIGIN` aponta para o projeto criado. Teste `https://confereflow-path-router.<seu-subdomínio>.workers.dev/app/confereflow/` e que `/` devolve 404. **Não adicione uma Route, Custom Domain ou DNS record ao Worker nesta fase.**
5. Execute os fluxos de conferência com dados fictícios na URL isolada, recarregue, teste offline após a primeira carga e verifique a persistência no mesmo navegador. Confirme que a aplicação GitHub Pages continua em `/confere-flow/`.

## Atualização e reversão

O Pages independente acompanha a branch selecionada e terá prévias de outras branches. O Worker é publicado separadamente; como a origem tem URL estável, alterações do app no Pages não exigem republicação do Worker. Antes de qualquer rota no domínio, revisar os resultados de navegador e a configuração da conta. A reversão futura consiste em remover/desabilitar apenas a Route do Worker; a landing e o projeto Pages do app permanecem independentes. A mudança de origem cria um IndexedDB/localStorage novos: dados do GitHub Pages não migram automaticamente.

Validação local/CI: `npm test`, `GITHUB_PAGES=true npm run build`, `npm run test:e2e`, `npm run build:cloudflare`, `npm run test:cloudflare-output`, `npm run test:e2e:cloudflare`.
