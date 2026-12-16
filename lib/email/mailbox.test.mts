import assert from 'node:assert/strict'
import { test } from 'node:test'
import { configuredMailbox, contactRecipients, includesEmail } from './mailbox.ts'

test('a single mailbox must be explicitly configured', () => {
  for (const value of [
    undefined,
    '',
    ' ',
    'broken',
    'user@localhost',
    'a@example.test,b@example.test',
    'a@example.test\r\nBcc:b@example.test',
  ]) {
    assert.equal(configuredMailbox(value), undefined)
  }
  assert.equal(configuredMailbox('  user+contact@example.test  '), 'user+contact@example.test')
})

test('generated copy can refer to the form but cannot contain an email destination', () => {
  assert.equal(includesEmail('Please visit /contact'), false)
  assert.equal(includesEmail('Write to a@example.test.'), true)
  assert.equal(includesEmail('a%40example.test'), true)
  assert.equal(includesEmail('Name <first.last+work@sub.example.test>'), true)
  assert.equal(includesEmail('USER%40EXAMPLE.TEST'), true)
  assert.equal(includesEmail('mailto:'), true)
})

test('versioned packages in chat and Fit Check are not email addresses', () => {
  for (const pkg of ['react@18.2.0', 'next@14.2.18', 'actions/checkout@v4.1', 'node@20.11']) {
    assert.equal(includesEmail(pkg), false)
    assert.equal(includesEmail(JSON.stringify({ strengths: [pkg] })), false)
    assert.equal(includesEmail(pkg + ' and user@example.test'), true)
  }
})

test('contact list replaces the fallback and keeps the first spelling of each address', () => {
  assert.deepEqual(
    contactRecipients(' One@example.test, two+contact@example.test , ONE@EXAMPLE.TEST ', 'old@example.test'),
    ['One@example.test', 'two+contact@example.test'],
  )
})

test('an explicit contact list must reach at least two distinct mailboxes', () => {
  for (const list of ['one@example.test', 'one@example.test, ONE@EXAMPLE.TEST']) {
    assert.equal(contactRecipients(list, undefined), undefined)
    assert.equal(contactRecipients(list, 'old@example.test'), undefined)
  }
})

test('only an absent contact list allows a valid single fallback', () => {
  assert.deepEqual(contactRecipients(undefined, ' one@example.test '), ['one@example.test'])
  assert.equal(contactRecipients(undefined, undefined), undefined)
  assert.equal(contactRecipients(undefined, 'one@example.test,two@example.test'), undefined)
  for (const invalid of [
    '', '  ', 'one@example.test,', ',one@example.test', 'one@example.test,,two@example.test',
    'one@example.test,broken', 'one@example.test,two..name@example.test',
    'one@example.test,second@-example.test', 'one@example.test,second@example..test',
    'one@example.test\r\nBcc:two@example.test', 'one@example.test;two@example.test',
  ]) {
    assert.equal(contactRecipients(invalid, 'old@example.test'), undefined)
  }
})
