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

Pull requests para `main` executam testes e build pelo workflow **Verify ConfereFlow changes**. A publicação do site continua vinculada a commits aprovados na `main`.

## Roteiro da demonstração

1. No dashboard, abra **NF-e 004.827** e selecione **Iniciar conferência**.
2. Registre as quantidades manualmente ou digite um SKU/EAN no campo de leitura. Cada leitura adiciona uma unidade. As quantidades esperadas ficam ocultas nesta etapa.
3. Informe, por exemplo, **23** unidades de café, **36** de açúcar e **48** de leite. Conclua para ver a falta de uma unidade e a aprovação bloqueada.
4. Selecione **Recontar produtos**. Informe **24**, **36** e **48**. Conclua e aprove o recebimento.
5. Use a pesquisa e o filtro de status para localizar documentos. O recebimento **NF-e 004.826** demonstra uma divergência entre pedido e nota fiscal, que não pode ser resolvida por recontagem.

As alterações da demonstração são salvas no `localStorage` deste navegador. A opção **Restaurar demonstração** no menu lateral repõe os dados iniciais. Não há backend, autenticação, banco remoto ou integração externa.

Se o servidor local não abrir, confirme que `npm run dev` continua em execução na mesma máquina do navegador e que a porta 5173 está livre. Dados locais incompatíveis são restaurados automaticamente para os exemplos iniciais. Se ocorrer outra falha de renderização, a tela de recuperação permite restaurar a demonstração.

## Evolução v0.2

- **Novo recebimento:** importar XML local de NF-e modelo 55, validar uma chave de acesso ou cadastrar nota e itens manualmente.
- **XML:** leitura no navegador, com limite de 10 MB. São extraídos número, série, chave, emitente, destinatário, código, descrição, unidade e quantidade da nota. O pedido de compra não faz parte do XML; para comparar pedido e NF, crie o recebimento manualmente com os dois valores. O protótipo não consulta a SEFAZ nem busca o XML pela chave.
- **Chave:** valida 44 dígitos, modelo e dígito verificador. A leitura por câmera usa `BarcodeDetector`/CODE-128 quando o navegador oferece esse recurso; leitores que digitam no campo também funcionam. A câmera requer permissão e uma origem segura como HTTPS ou `localhost`.
- **Políticas:** escolha conferência cega ou aberta, recontagem obrigatória, aprovação manual para recebimentos sem divergência e solicitação de recebimento parcial. As políticas ficam no navegador e não podem ser alteradas enquanto houver uma contagem em andamento. Divergências sempre bloqueiam aprovação e exigem uma decisão registrada.
- **Contagem:** quantidades aceitam decimais e zero; campo vazio continua significando “não contado”. O progresso é salvo localmente e pode ser retomado ao reabrir o recebimento depois de uma atualização da página.
- **Histórico:** ações, recontagens, quantidades anteriores e decisões ficam vinculadas ao recebimento.

Todos os dados e políticas persistem somente no `localStorage` do navegador atual. Eles não são sincronizados entre aparelhos. Não importe XMLs reais em uma versão publicada para demonstração compartilhada: os dados permanecem no dispositivo, mas não há controle de acesso, cópia de segurança ou isolamento por usuário. Não há backend, certificado digital, consulta fiscal, vinculação automática a pedidos, scanner universal ou validação fiscal completa de todo o leiaute da NF-e.

### Testar a evolução

```bash
npm test
npm run build
GITHUB_PAGES=true npm run build
```

Os testes automatizados cobrem chave válida/inválida e seu checksum, modelo 55, quantidade zero, decimais, divergências e comparações com 1 e 100 itens. No navegador, use **Novo recebimento** para testar XML, chave e cadastro manual; em seguida confira valores abaixo/acima, zero, recontagem, decisões e retomada após atualizar. A câmera precisa de HTTPS e suporte a `BarcodeDetector`; caso contrário, digite a chave ou use um scanner como teclado.

Uma amostra dos tempos medidos no ambiente de teste está em [docs/performance-v0.2.md](docs/performance-v0.2.md). `npm test` requer Node.js 22.12 ou mais recente; desenvolvimento e build seguem compatíveis com Node.js 20.19+.
