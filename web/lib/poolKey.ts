import { encodeAbiParameters, keccak256, parseAbiParameters, type Address } from "viem";

const poolKeyParameters = parseAbiParameters("address, address, uint24, int24, address");

export type PoolKey = readonly [Address, Address, number, number, Address];

export function poolKeyId(key: PoolKey) {
  return keccak256(encodeAbiParameters(poolKeyParameters, key));
}
