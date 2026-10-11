import test from 'node:test'
import assert from 'node:assert/strict'
import { validateAccessKey } from '../src/nfe.ts'
import { getDifference, hasDivergence } from '../src/types.ts'

function keyFor(model = '55') {
  const first43 = `35261012345678000195${model}001000000001100000000`
  assert.equal(first43.length, 43)
  let weight = 2
  let sum = 0
  for (let index = 42; index >= 0; index -= 1) {
    sum += Number(first43[index]) * weight
    weight = weight === 9 ? 2 : weight + 1
  }
  const remainder = sum % 11
  const digit = remainder < 2 ? 0 : 11 - remainder
  return `${first43}${digit}`
}

test('valida uma chave NF-e modelo 55 com dígito verificador correto', () => {
  const key = keyFor()
  assert.equal(key.length, 44)
  assert.deepEqual(validateAccessKey(key), { valid: true })
})

test('rejeita chave curta e dígito verificador inválido', () => {
  assert.match(validateAccessKey('123').message, /44 dígitos/)
  const valid = keyFor()
  const invalid = `${valid.slice(0, 43)}${Number(valid[43]) === 9 ? '0' : Number(valid[43]) + 1}`
  assert.match(validateAccessKey(invalid).message, /dígito verificador/)
})

test('rejeita modelo diferente mesmo quando a chave tem checksum válido', () => {
  assert.match(validateAccessKey(keyFor('65')).message, /modelo 55/)
})

test('classifica recebimento correto, falta, excesso, zero e ausência física', () => {
  const product = { sku: 'A', barcode: '', name: 'Produto', detail: '', unit: 'kg', ordered: 2.5, invoiced: 2.5 }
  assert.equal(getDifference(product, 2.5), 'ok')
  assert.equal(getDifference(product, 2.25), 'short')
  assert.equal(getDifference(product, 3), 'excess')
  assert.equal(getDifference(product, 0), 'not-received')
  assert.equal(getDifference(product, null), 'short')
  assert.equal(getDifference({ ...product, ordered: 2 }, 2.5), 'document')
  assert.equal(getDifference({ ...product, ordered: null }, 2.5), 'ok')
})

test('compara listas operacionais de 2, 10, 50 e 70 itens, além de 1 e 100 itens', () => {
  const product = (index) => ({ sku: `SKU-${index}`, barcode: '', name: `Produto ${index}`, detail: '', unit: 'kg', ordered: 1.25, invoiced: 1.25 })
  const one = product(1)
  assert.equal(hasDivergence({ products: [one], counts: { [one.sku]: 1.25 } }), false)
  for (const size of [2, 10, 50, 70]) {
    const products = Array.from({ length: size }, (_, index) => product(index))
    const counts = Object.fromEntries(products.map((item) => [item.sku, 1.25]))
    assert.equal(hasDivergence({ products, counts }), false, `${size} itens corretos não devem divergir`)
    assert.equal(hasDivergence({ products, counts: { ...counts, [`SKU-${size - 1}`]: 0 } }), true, `${size} itens devem apontar item não recebido`)
  }
  const hundred = Array.from({ length: 100 }, (_, index) => product(index))
  const complete = Object.fromEntries(hundred.map((item) => [item.sku, 1.25]))
  assert.equal(hasDivergence({ products: hundred, counts: complete }), false)
  assert.equal(hasDivergence({ products: hundred, counts: { ...complete, 'SKU-99': 0 } }), true)
})
