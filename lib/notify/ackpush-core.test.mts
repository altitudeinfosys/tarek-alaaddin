// Run with: npm test  (node:test, Node strips the TypeScript types)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { blogWake, recordBlogDelivery, verifyAckPushSignature, switchActionFrom, parseVisitorContact, fitMessage, jobHint, occurredAtFrom, isStaleSwitchEvent } from './ackpush-core.ts'

const SECRET = 'whsec_test'
const sign = (t: number, body: string, secret = SECRET) =>
  `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`

test('accepts a fresh, correctly signed body', () => {
  const body = '{"event":"message.answered"}'
  assert.equal(verifyAckPushSignature(SECRET, sign(1000, body), body, 1010), true)
})

test('rejects a tampered body, wrong secret, stale timestamp, or missing header', () => {
  const body = '{"event":"message.answered"}'
  assert.equal(verifyAckPushSignature(SECRET, sign(1000, body), body + ' ', 1000), false)
  assert.equal(verifyAckPushSignature(SECRET, sign(1000, body, 'other'), body, 1000), false)
  assert.equal(verifyAckPushSignature(SECRET, sign(1000, body), body, 1000 + 301), false)
  assert.equal(verifyAckPushSignature(SECRET, null, body, 1000), false)
  assert.equal(verifyAckPushSignature(SECRET, 't=abc,v1=00', body, 1000), false)
  assert.equal(verifyAckPushSignature('', sign(1000, body, ''), body, 1000), false)
})

test('maps only answered switch actions', () => {
  assert.equal(switchActionFrom({ event: 'message.answered', response: { action_key: 'disable_ai' } }), 'disable')
  assert.equal(switchActionFrom({ event: 'message.answered', response: { action_key: 'enable_ai' } }), 'enable')
  assert.equal(switchActionFrom({ event: 'message.snoozed', response: { action_key: 'disable_ai' } }), null)
  assert.equal(switchActionFrom({ event: 'message.answered', response: { action_key: 'reply' } }), null)
  assert.equal(switchActionFrom({ event: 'message.answered', response: null }), null)
  assert.equal(switchActionFrom('nope'), null)
})

test('visitor contact is optional and validated', () => {
  assert.deepEqual(parseVisitorContact(undefined, undefined), { ok: true, contact: { name: null, email: null } })
  assert.deepEqual(parseVisitorContact('  Ann ', ' ann@corp.com '), { ok: true, contact: { name: 'Ann', email: 'ann@corp.com' } })
  assert.deepEqual(parseVisitorContact('', ''), { ok: true, contact: { name: null, email: null } })
  assert.equal(parseVisitorContact('Ann', 'not-an-email').ok, false)
  assert.equal(parseVisitorContact('x'.repeat(101), '').ok, false)
  assert.equal(parseVisitorContact(42, '').ok, false)
})

test('messages are clipped to AckPush limits', () => {
  const m = fitMessage({ title: 'x'.repeat(300), body: 'y'.repeat(5000) })
  assert.equal(m.title.length, 200)
  assert.equal(m.body?.length, 4000)
  assert.equal(fitMessage({ title: '  ' }).title, 'tarekalaaddin.com')
})

test('job hint is the first non-empty line', () => {
  assert.equal(jobHint('\n\n  Senior Engineer, Payments  \nWe are hiring'), 'Senior Engineer, Payments')
})

test('late retries older than the last switch change are stale', () => {
  const at = occurredAtFrom({ occurred_at: '2026-11-14T10:00:00Z' })
  assert.ok(at)
  assert.equal(isStaleSwitchEvent(at, new Date('2026-11-14T10:05:00Z')), true)
  assert.equal(isStaleSwitchEvent(at, new Date('2026-11-14T09:55:00Z')), false)
  assert.equal(isStaleSwitchEvent(at, null), false)
  assert.equal(isStaleSwitchEvent(occurredAtFrom({ occurred_at: 'garbage' }), new Date()), false)
})

test('signed blog deliveries require matching delivery IDs and durable insert before success', async () => {
  const payload = {
    id: 'whd_123', event: 'message.answered',
    message: { id: '00000000-0000-0000-0000-000000000001', title: 'private', metadata: { source: 'blog-approval' } },
    response: { action_key: 'yes', text: 'private' },
  }
  const raw = JSON.stringify(payload)
  const signature = sign(1000, raw)
  assert.equal(verifyAckPushSignature(SECRET, signature, Buffer.from(raw), 999), true)
  assert.equal(verifyAckPushSignature(SECRET, signature, raw, 699), false)
  assert.equal(verifyAckPushSignature(SECRET, signature, raw.replace('123', '124'), 999), false)
  const rows = new Map<string, string>()
  const insert = async (key: string, value: string) => {
    if (rows.has(key)) return false
    rows.set(key, value)
    return true
  }
  assert.equal(await recordBlogDelivery({}, null, true, insert), null)
  assert.equal(await recordBlogDelivery(payload, payload.id, false, insert), 503)
  for (const id of [null, 'whd_124', 'bad']) {
    assert.equal(await recordBlogDelivery(payload, id, true, insert), 400)
  }
  assert.equal(await recordBlogDelivery(payload, payload.id, true, async () => { throw Error('private') }), 503)
  assert.equal(rows.size, 0)
  const wakes: string[] = []
  const wake = async (id: string) => {
    wakes.push(id)
    throw Error('offline')
  }
  for (let i = 0; i < 2; i++) assert.equal(await recordBlogDelivery(payload, payload.id, true, insert, wake), 204)
  assert.deepEqual(wakes, [payload.id])
  assert.deepEqual([...rows], [['blog-receipt:whd_123', JSON.stringify({ message: payload.message.id, event: payload.event })]])
})

test('T3 wake signs only the opaque delivery ID and a fixed poll instruction', async () => {
  const { body, signature } = blogWake('whd_123', 'synthetic-relay')
  assert.deepEqual(JSON.parse(body), { id: 'whd_123', kind: 'blog-poll' })
  assert.equal(signature, createHmac('sha256', 'synthetic-relay').update(body).digest('hex'))
  const payload = {
    id: 'whd_124', event: 'message.snoozed',
    message: { id: '00000000-0000-0000-0000-000000000001', metadata: { source: 'blog-approval' } },
  }
  let wakes = 0
  const wake = async () => { wakes++ }
  assert.equal(await recordBlogDelivery(payload, payload.id, true, async () => true, wake), 204)
  payload.event = 'message.answered'
  assert.equal(await recordBlogDelivery(payload, payload.id, true, async () => { throw Error() }, wake), 503)
  assert.equal(wakes, 0)
})
