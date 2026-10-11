# ConfereFlow

Protótipo web de recebimento e conferência de mercadorias para pequenas e médias empresas. Usa React, TypeScript, Vite e Tailwind CSS. Todos os documentos são fictícios e ficam apenas no navegador.

## Executar

Requer Node.js 20.19+ ou 22.12+ e npm.

```bash
npm ci
npm run dev
```

No ambiente Linux da nuvem, onde o cache padrão do npm não é gravável, use `npm_config_cache=/tmp/confereflow-npm-cache npm ci`. O servidor usa a **porta 5173** e avisa se ela estiver ocupada. Para gerar a versão de produção:

```bash
npm run build
npm run preview
```

## Publicar com GitHub Pages

O código-fonte deve ser enviado ao repositório `Matheusroc/confere-flow`. O workflow em `.github/workflows/deploy.yml` instala as dependências com `npm ci`, compila o app com a base `/confere-flow/` e publica `dist` sempre que houver um novo commit na branch `main`. O build local continua usando `/`.

No GitHub, abra **Settings → Pages → Build and deployment** e selecione **GitHub Actions** como fonte. Deixe o GitHub Actions habilitado para o repositório. Depois de enviar as alterações à `main`, acompanhe **Actions → Deploy ConfereFlow to GitHub Pages** e aguarde os jobs `build` e `deploy` concluírem. O endereço esperado, após a primeira publicação bem-sucedida, é `https://matheusroc.github.io/confere-flow/`.

O aplicativo usa apenas navegação interna por estado e abre sempre na página inicial do projeto. Não há rotas como `/recebimentos` para configurar no servidor; recarregar o endereço publicado volta ao dashboard. O favicon e os arquivos do build usam o caminho correto do repositório.

Para conferir o build de Pages antes de enviar ao GitHub:

```bash
GITHUB_PAGES=true npm run build
```

O repositório contém somente dados fictícios locais. Nenhuma credencial, API paga ou informação real de empresas é necessária. A publicação do código-fonte em um repositório público torna esses dados de demonstração visíveis a todos.

## Roteiro da demonstração

1. No dashboard, abra **NF-e 004.827** e selecione **Iniciar conferência**.
2. Registre as quantidades manualmente ou digite um SKU/EAN no campo de leitura. Cada leitura adiciona uma unidade. As quantidades esperadas ficam ocultas nesta etapa.
3. Informe, por exemplo, **23** unidades de café, **36** de açúcar e **48** de leite. Conclua para ver a falta de uma unidade e a aprovação bloqueada.
4. Selecione **Recontar produtos**. Informe **24**, **36** e **48**. Conclua e aprove o recebimento.
5. Use a pesquisa e o filtro de status para localizar documentos. O recebimento **NF-e 004.826** demonstra uma divergência entre pedido e nota fiscal, que não pode ser resolvida por recontagem.

As alterações da demonstração são salvas no `localStorage` deste navegador. A opção **Restaurar demonstração** no menu lateral repõe os dados iniciais. Não há backend, autenticação, banco remoto ou integração externa.

Se o servidor local não abrir, confirme que `npm run dev` continua em execução na mesma máquina do navegador e que a porta 5173 está livre. Dados locais incompatíveis são restaurados automaticamente para os exemplos iniciais. Se ocorrer outra falha de renderização, a tela de recuperação permite restaurar a demonstração.
