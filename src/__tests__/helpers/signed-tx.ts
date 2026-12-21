import { decode, type NetworkType, txDstForNetwork } from '@amadeus-protocol/sdk'
import { bls12_381 as bls } from '@noble/curves/bls12-381'

const textDecoder = new TextDecoder()

function readField(term: unknown, name: string): unknown {
	if (!(term instanceof Map)) throw new Error(`Expected a map holding "${name}"`)
	const entry = [...term].find(
		([key]) => key instanceof Uint8Array && textDecoder.decode(key) === name
	)
	if (!entry) throw new Error(`Field "${name}" not found`)
	return entry[1]
}

function readBytes(term: unknown, name: string): Uint8Array {
	const value = readField(term, name)
	if (!(value instanceof Uint8Array)) throw new Error(`Field "${name}" is not bytes`)
	return value
}

/** A packed tx split into its parts. Since SDK 1.9.0 every tx gets its own nonce. */
export function readSignedTx(txPacked: Uint8Array | number[]) {
	const envelope = decode(txPacked)
	const tx = readField(envelope, 'tx')
	return {
		hash: readBytes(envelope, 'hash'),
		signature: readBytes(envelope, 'signature'),
		signer: readBytes(tx, 'signer'),
		nonce: readField(tx, 'nonce'),
		action: readField(tx, 'action')
	}
}

/** True when the tx signature verifies under the given network's transaction DST. */
export function verifiesOn(txPacked: Uint8Array | number[], network?: NetworkType): boolean {
	const { hash, signature, signer } = readSignedTx(txPacked)
	return bls.verify(signature, hash, signer, { DST: txDstForNetwork(network) })
}
