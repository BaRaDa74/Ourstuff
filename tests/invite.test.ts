import { describe, expect, test } from 'bun:test'
import { inviteCodeFromHash, inviteLink } from '../src/lib/invite'

describe('inviteCodeFromHash', () => {
  test('reads a code from an invite link', () => {
    expect(inviteCodeFromHash('#/join/3635F6EF11')).toBe('3635F6EF11')
    expect(inviteCodeFromHash('#join/3635f6ef11')).toBe('3635F6EF11')
  })

  test('ignores hashes that are not invites', () => {
    expect(inviteCodeFromHash('')).toBeNull()
    expect(inviteCodeFromHash('#/spaces')).toBeNull()
    expect(inviteCodeFromHash('#/join/')).toBeNull()
    expect(inviteCodeFromHash('#/join/abc')).toBeNull()
  })
})

describe('inviteLink', () => {
  test('puts the code in the hash of the app origin', () => {
    expect(inviteLink('https://relay-a618az.freebuff.site', '3635f6ef11')).toBe(
      'https://relay-a618az.freebuff.site/#/join/3635F6EF11',
    )
    expect(inviteLink('http://127.0.0.1:5173/', '3635F6EF11')).toBe('http://127.0.0.1:5173/#/join/3635F6EF11')
  })

  test('falls back to the bare code with no usable origin', () => {
    expect(inviteLink('null', '3635F6EF11')).toBe('3635F6EF11')
  })
})
