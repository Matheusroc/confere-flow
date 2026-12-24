# ConfereFlow

Protótipo para conferir mercadoria na chegada. Compara o pedido, a nota fiscal e o que chegou de verdade, e mostra a diferença antes de ela virar retrabalho.

**[Abrir a demonstração](https://matheusroc.github.io/confere-flow/)** · roda no navegador, sem cadastro e só com dados fictícios

![Resultado de uma conferência: chegaram 23 cafés, mas o pedido e a nota dizem 24](docs/imagens/conferencia.png)

## O problema

A mercadoria chega, alguém confere com pressa e a falta só aparece dias depois, quando a nota já foi lançada. O ConfereFlow coloca essa checagem no momento da entrega.

## O que ele faz

- **Conferência cega:** quem conta não vê a quantidade esperada, então não confirma no automático
- **Aponta a diferença** por produto e bloqueia a aprovação enquanto ela não for resolvida
- **Lê o XML da NF-e** no próprio navegador e valida a chave de acesso
- **Funciona sem internet** depois da primeira visita, e retoma a contagem de onde parou
- **Guarda o histórico** de contagens, recontagens e decisões

## Teste em 1 minuto

1. Na demonstração, vá em **Recebimentos**, abra a **NF-e 004.827** e clique em **Iniciar conferência**.
2. Informe **23** cafés, **36** açúcares e **48** leites.
3. Conclua. Falta um café, e a aprovação fica bloqueada.

## Feito com

React · TypeScript · Vite · Tailwind CSS · IndexedDB · Playwright

## Rodar no computador

Precisa do Node.js 22.12 ou mais novo.

```bash
npm ci
npm run dev
```

Os testes rodam com `npm test`. Detalhes de funcionamento, publicação e testes no navegador estão no [manual](docs/manual.md).

## Limites

É um protótipo. Os dados ficam só no navegador de quem usa: não há servidor, login nem integração com ERP. Não importe notas reais na demonstração.

---

Feito por [Matheus da Rocha](https://matheusdarocha.com.br), com ajuda de IA.
