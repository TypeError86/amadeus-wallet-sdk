import {
	derivePublicKeyFromSeedBase58,
	fromBase58,
	generateKeypair,
	TransactionBuilder
} from '@amadeus-protocol/sdk'
import { describe, expect, it } from 'vitest'

import { verifyApiKey } from '../crypto/apikey'
import { verifyMessage } from '../crypto/message'
import { makeRequest } from '../transport/envelope'
import { handleRequest } from '../wallet/handler'
import { readSignedTx } from './helpers/signed-tx'

const FIXED_NOW = 1_780_000_000_000

describe('wallet handler', () => {
	const { privateKey: seed } = generateKeypair()
	const address = derivePublicKeyFromSeedBase58(seed)
	const { publicKey: recipient } = generateKeypair()
	const ctx = { seed, address }

	it('handles amadeus_getAccounts', () => {
		const req = makeRequest({
			id: '1',
			method: 'amadeus_getAccounts',
			origin: 'https://x',
			params: {},
			now: FIXED_NOW
		})
		const res = handleRequest(req, ctx)
		expect(res.ok).toBe(true)
		if (res.ok) expect(res.result).toEqual({ accounts: [address] })
	})

	it('handles amadeus_signTransaction (matches the SDK)', () => {
		const req = makeRequest({
			id: '2',
			method: 'amadeus_signTransaction',
			origin: 'https://x',
			params: {
				contract: 'Coin',
				method: 'transfer',
				args: [recipient, '1000000000', 'AMA']
			}
		})
		const res = handleRequest(req, ctx)
		expect(res.ok).toBe(true)
		const sdk = new TransactionBuilder(seed).buildAndSign('Coin', 'transfer', [
			fromBase58(recipient),
			'1000000000',
			'AMA'
		])
		if (res.ok) {
			// Nonces differ per tx (SDK 1.9.0+), so compare the signer and action.
			const ours = readSignedTx((res.result as { txPacked: number[] }).txPacked)
			const expected = readSignedTx(sdk.txPacked)
			expect({ signer: ours.signer, action: ours.action }).toEqual({
				signer: expected.signer,
				action: expected.action
			})
		}
	})

	it('handles amadeus_generateApiKey (verifiable token)', () => {
		const req = makeRequest({
			id: '3',
			method: 'amadeus_generateApiKey',
			origin: 'https://x',
			params: { aud: 'amadeus', exp_in: 3600 }
		})
		const res = handleRequest(req, ctx)
		expect(res.ok).toBe(true)
		if (res.ok) {
			const { apiKey } = res.result as { apiKey: string }
			const verified = verifyApiKey(apiKey, { aud: 'amadeus' })
			expect(verified.valid).toBe(true)
			if (verified.valid) expect(verified.address).toBe(address)
		}
	})

	it('handles amadeus_signMessage (verifiable signature)', () => {
		const req = makeRequest({
			id: '6',
			method: 'amadeus_signMessage',
			origin: 'https://x',
			params: { message: 'Sign in to Amadeus @ 1780000000' },
			now: FIXED_NOW
		})
		const res = handleRequest(req, ctx)
		expect(res.ok).toBe(true)
		if (res.ok) {
			const { message, signature, address: signer } = res.result as {
				message: string
				signature: string
				address: string
			}
			expect(signer).toBe(address)
			expect(verifyMessage({ message, signature, address })).toBe(true)
		}
	})

	it('rejects an empty amadeus_signMessage', () => {
		const req = makeRequest({
			id: '7',
			method: 'amadeus_signMessage',
			origin: 'https://x',
			params: { message: '' },
			now: FIXED_NOW
		})
		const res = handleRequest(req, ctx)
		expect(res.ok).toBe(false)
		if (!res.ok) expect(res.error.code).toBe('INVALID_ARGUMENT')
	})

	it('returns an error response (never throws) on bad params', () => {
		const req = makeRequest({
			id: '4',
			method: 'amadeus_signTransaction',
			origin: 'https://x',
			params: { nope: true },
			now: FIXED_NOW
		})
		const res = handleRequest(req, ctx)
		expect(res.ok).toBe(false)
		if (!res.ok) expect(res.error.code).toBe('INVALID_ARGUMENT')
	})

	it('reports switchNetwork as app-delegated rather than crashing', () => {
		const req = makeRequest({
			id: '5',
			method: 'amadeus_switchNetwork',
			origin: 'https://x',
			params: { network: 'testnet' },
			now: FIXED_NOW
		})
		const res = handleRequest(req, ctx)
		expect(res.ok).toBe(false)
	})

	it('reports switchAccount as app-delegated rather than crashing', () => {
		const req = makeRequest({
			id: '8',
			method: 'amadeus_switchAccount',
			origin: 'https://x',
			params: { account: address },
			now: FIXED_NOW
		})
		const res = handleRequest(req, ctx)
		expect(res.ok).toBe(false)
		if (!res.ok) {
			expect(res.error.code).toBe('INVALID_ARGUMENT')
			expect(res.error.message).toMatch(
				/amadeus_switchAccount must be handled by the wallet app/
			)
		}
	})
})
