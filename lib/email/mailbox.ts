import { createHash } from 'node:crypto'

// Reject the unowned legacy mailbox even if it is still set in a deployment.
// Keep the address itself out of this public repository.
const retiredMailbox = '40076d25181ce8c71a73a4acf7ad6d42dd78a5de7634fb3dca266b459c8f61c2'

export function configuredMailbox(value: string | undefined): string | undefined {
  const address = value?.trim()
  if (!address || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>".]+$/.test(address)) return
  if (createHash('sha256').update(address.toLowerCase()).digest('hex') === retiredMailbox) return
  return address
}

const mailboxAtom = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+$/i
const domainLabel = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i

// A configured list replaces the legacy mailbox entirely, even when empty.
// Validate every entry before allowing any delivery.
export function contactRecipients(
  list: string | undefined,
  legacy: string | undefined,
): string[] | undefined {
  const recipients = new Map<string, string>()
  for (const value of list === undefined ? [legacy] : list.split(',')) {
    const address = configuredMailbox(value)
    if (!address || address.length > 254) return
    const [local, domain] = address.split('@')
    if (local.length > 64 || !local.split('.').every(part => mailboxAtom.test(part))) return
    if (!domain.split('.').every(label => domainLabel.test(label))) return

    const key = address.toLowerCase()
    if (!recipients.has(key)) recipients.set(key, address)
  }
  // Only the legacy fallback may deliver to a single inbox.
  if (list !== undefined && recipients.size < 2) return
  return Array.from(recipients.values())
}

// Do not publish an address guessed by an assistant or echoed from visitor input.
export function includesEmail(text: string): boolean {
  return /mailto:|[\w.+-]+(?:@|%40)[\w.-]+\.[a-z]{2,}\b/i.test(text)
}
