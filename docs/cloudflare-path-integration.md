# ConfereFlow em `/app/confereflow/` — Worker existente

Esta integração é **exclusivamente demonstrativa**, com dados fictícios no navegador. Se futuramente anexado a `focoemgestao.online`, o app compartilhará sua origem de segurança com a landing. Não usar dados reais de clientes ou tratar essa configuração como SaaS multiempresa.

## Diagnóstico do primeiro deploy

O projeto Workers já criado em `confereflow-focoemgestao.matheusdarocha21.workers.dev` foi publicado com `npm run build`, que usa a base padrão `/`. No HTML servido em `/app/confereflow/`, o manifesto apontava para `/manifest.webmanifest` e JS/CSS para `/assets/*`. O Service Worker era `/service-worker.js`, com escopo de raiz. `/app/confereflow/assets/missing.js`, `/` e outras rotas recebiam `200 text/html` por fallback SPA. Isso mascara URLs erradas e inviabiliza o isolamento na futura origem institucional.

## Configuração revisada

O único Worker do aplicativo usa `wrangler.jsonc` na raiz, nome `confereflow-focoemgestao`, assets estáticos de `dist-cloudflare` e `not_found_handling: 404-page`. O build `npm run build:cloudflare` cria a árvore `/app/confereflow/` dentro da saída, com base Vite correspondente. O arquivo `_headers` define revalidação para HTML, manifesto e Service Worker e cache longo para JS/CSS com hash. Não há proxy nem transmissão de Cookie/Authorization a uma origem remota. O antigo roteador para Pages foi removido.

| Destino | Build | Saída | Base |
| --- | --- | --- | --- |
| GitHub Pages | `GITHUB_PAGES=true npm run build` | `dist` | `/confere-flow/` |
| Worker atual | `npm run build:cloudflare` | `dist-cloudflare` | `/app/confereflow/` |

No painel do projeto Workers existente, alterar **somente após revisar o PR e autorizar o deploy**: build command para `npm run build:cloudflare`; deploy command permanece `npx wrangler deploy`; root directory permanece na raiz do repositório; branch de produção conforme a configuração atual. O Wrangler lerá `wrangler.jsonc` e publicará assets da saída correta. Não criar projeto Pages adicional. O nome em `wrangler.jsonc` deve corresponder exatamente ao Worker existente; não adicionar `routes` ou `custom_domain` neste estágio.

Após o deploy da revisão no workers.dev, verificar `/app/confereflow/` e o HTML gerado (todos os assets sob `/app/confereflow/`); `manifest.webmanifest`, `service-worker.js`, assets, recarga e offline; 404 verdadeiro para `/`, `/assets/*` e arquivo ausente; Service Worker com escopo `/app/confereflow/`. Usuários que já abriram o deploy errado podem ter o Service Worker antigo com escopo `/` nesse host workers.dev: conferir em DevTools → Application → Service Workers e removê-lo nesse host de demonstração se impedir a validação. O domínio institucional não recebeu esse SW antigo.

## Rota futura e reversão

Depois da validação isolada, o **mesmo Worker** pode receber uma Route exata `focoemgestao.online/app/confereflow/*` na zona Cloudflare, sem DNS novo nem proxy adicional. Usar links com barra final para a entrada `/app/confereflow/`. A landing conserva suas próprias rotas fora desse prefixo. **Esta Route não deve ser criada nesta fase.** Se ativada no futuro, revertê-la desabilitando ou removendo apenas a Route; o Worker no workers.dev e a landing continuam independentes.

IndexedDB/localStorage ficam vinculados à origem: os dados do GitHub Pages e do workers.dev não migram automaticamente ao domínio. O Service Worker do app tem escopo de caminho, mas a origem de segurança continua compartilhada; qualquer lançamento com dados reais exige outro desenho de isolamento e autenticação.

Comandos de revisão: `npm test`, `GITHUB_PAGES=true npm run build`, `npm run test:e2e`, `npm run build:cloudflare`, `npm run test:cloudflare-output`, `npm run test:e2e:cloudflare` (este último sobe o Wrangler local para testar o comportamento real de assets).
