import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

test('boundary de orders permanece puro, lazy e sem acesso direto privado', async () => {
  const paths = [
    '../../src/domain/orderPayload.js',
    '../../src/domain/publicOrderMapper.js',
    '../../src/repositories/supabaseOrderRepository.js',
    '../../src/services/checkoutController.js',
    '../../src/utils/orderMessage.js',
  ]
  const sources = await Promise.all(paths.map((path) => readFile(new URL(path, import.meta.url), 'utf8')))
  for (const source of sources) {
    assert.doesNotMatch(source, /service_role|private\.(orders|order_items|inventory)|window\.open|wa\.me|from ['"]react|\.jsx['"]/i)
  }
  assert.match(sources[2], /schema\('api'\)\.rpc\('create_order'/)

  const index = await readFile(new URL('../../src/repositories/index.js', import.meta.url), 'utf8')
  assert.match(index, /export function getOrderRepository/)
  assert.match(index, /import\('\.\/supabaseOrderRepository\.js'\)/)
})

test('nenhuma página, rota ou CartProvider foi acrescentado ao boundary', async () => {
  const controller = await readFile(new URL('../../src/services/checkoutController.js', import.meta.url), 'utf8')
  assert.doesNotMatch(controller, /CartProvider|clearCart|navigate|WhatsApp|window/)
})

test('checkout público usa controller, permanece guest e não acessa RPC diretamente', async () => {
  const [app, cartPage, checkoutPage, provider] = await Promise.all([
    readFile(new URL('../../src/App.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../src/pages/CartPage.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../src/pages/CheckoutPage.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../src/context/CartProvider.jsx', import.meta.url), 'utf8'),
  ])
  assert.match(app, /path="\/checkout" element={<CheckoutPage/)
  assert.match(cartPage, /to="\/checkout"/)
  assert.doesNotMatch(cartPage, /create_order|window\.open|buildCartMessage/)
  assert.match(checkoutPage, /createCheckoutController/)
  assert.match(checkoutPage, /new CheckoutSubmission/)
  assert.doesNotMatch(checkoutPage, /\.rpc\(|create_order|localStorage|sessionStorage/)
  assert.match(provider, /case 'CLEAR_CART':[^]*return \[\]/)
  assert.doesNotMatch(provider, /localStorage\.clear/)
})
