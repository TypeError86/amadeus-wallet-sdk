import {
	derivePublicKeyFromSeedBase58,
	fromBase58,
	generateKeypair,
	NetworkType,
	TransactionBuilder
} from '@amadeus-protocol/sdk'
import { describe, expect, it } from 'vitest'

import { encodeBinaryValues } from '../binary'
import { signTransaction } from '../tx'
import { readSignedTx, verifiesOn } from './helpers/signed-tx'

// Nonces differ per tx (SDK 1.9.0+), so SDK parity compares everything but the nonce.
function withoutNonce(txPacked: Uint8Array | number[]) {
	const { signer, action } = readSignedTx(txPacked)
	return { signer, action }
}

describe('signTransaction', () => {
	const { privateKey: seed } = generateKeypair()
	const signerPk = fromBase58(derivePublicKeyFromSeedBase58(seed))
	const { publicKey: recipient } = generateKeypair()

	it('returns txPacked as a plain number[]', () => {
		const result = signTransaction({
			seed,
			contract: 'Coin',
			method: 'transfer',
			args: [recipient, '1000000000', 'AMA']
		})
		expect(Array.isArray(result.txPacked)).toBe(true)
		expect(result.txPacked.every((byte) => typeof byte === 'number')).toBe(true)
		expect(typeof result.txHash).toBe('string')
	})

	it('Coin.transfer matches the SDK with a decoded recipient', () => {
		const ours = signTransaction({
			seed,
			contract: 'Coin',
			method: 'transfer',
			args: [recipient, '1000000000', 'AMA']
		})
		const sdk = new TransactionBuilder(seed).buildAndSign('Coin', 'transfer', [
			fromBase58(recipient),
			'1000000000',
			'AMA'
		])
		expect(withoutNonce(ours.txPacked)).toEqual(withoutNonce(sdk.txPacked))
		expect(readSignedTx(ours.txPacked).signer).toEqual(signerPk)
		expect(verifiesOn(ours.txPacked)).toBe(true)
	})

	it('decodes tagged binary args to match a raw-bytes SDK call', () => {
		const rawBytes = fromBase58(recipient)
		const wireArgs = encodeBinaryValues([rawBytes, '5']) as unknown[]
		const ours = signTransaction({ seed, contract: 'Custom', method: 'poke', args: wireArgs })
		const sdk = new TransactionBuilder(seed).buildAndSign('Custom', 'poke', [rawBytes, '5'])
		expect(withoutNonce(ours.txPacked)).toEqual(withoutNonce(sdk.txPacked))
	})

	it('gives two transactions signed in the same instant different hashes', () => {
		const args = [recipient, '1000000000', 'AMA']
		const first = signTransaction({ seed, contract: 'Coin', method: 'transfer', args })
		const second = signTransaction({ seed, contract: 'Coin', method: 'transfer', args })
		expect(second.txHash).not.toBe(first.txHash)
	})
})

describe('signTransaction network binding', () => {
	const { privateKey: seed } = generateKeypair()
	const { publicKey: recipient } = generateKeypair()
	const args = [recipient, '1000000000', 'AMA']

	it('defaults to mainnet', () => {
		const signed = signTransaction({ seed, contract: 'Coin', method: 'transfer', args })
		expect(verifiesOn(signed.txPacked, NetworkType.MAINNET)).toBe(true)
		expect(verifiesOn(signed.txPacked, NetworkType.TESTNET)).toBe(false)
	})

	it('testnet binds to a different DST', () => {
		const main = signTransaction({
			seed,
			contract: 'Coin',
			method: 'transfer',
			args,
			network: NetworkType.MAINNET
		})
		const test = signTransaction({
			seed,
			contract: 'Coin',
			method: 'transfer',
			args,
			network: NetworkType.TESTNET
		})
		expect(withoutNonce(test.txPacked)).toEqual(withoutNonce(main.txPacked))
		expect(verifiesOn(main.txPacked, NetworkType.MAINNET)).toBe(true)
		expect(verifiesOn(main.txPacked, NetworkType.TESTNET)).toBe(false)
		expect(verifiesOn(test.txPacked, NetworkType.TESTNET)).toBe(true)
		expect(verifiesOn(test.txPacked, NetworkType.MAINNET)).toBe(false)
	})
})
