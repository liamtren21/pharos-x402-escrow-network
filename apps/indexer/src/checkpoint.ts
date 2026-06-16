import type { BlockCursor, IndexerCheckpoint } from "./types.js";

export interface BlockRange {
  fromBlock: bigint;
  toBlock: bigint;
}

export function nextBlockRange(
  checkpoint: IndexerCheckpoint,
  chainHead: bigint,
  maxBlocks: bigint,
): BlockRange | undefined {
  if (maxBlocks <= 0n) throw new Error("maxBlocks must be positive");
  if (checkpoint.nextBlock > chainHead) return undefined;
  const boundedEnd = checkpoint.nextBlock + maxBlocks - 1n;
  return {
    fromBlock: checkpoint.nextBlock,
    toBlock: boundedEnd < chainHead ? boundedEnd : chainHead,
  };
}

export function requiresRewind(
  checkpoint: IndexerCheckpoint,
  firstBlock: BlockCursor,
): boolean {
  return (
    checkpoint.lastBlockHash !== undefined &&
    checkpoint.lastBlockHash !== firstBlock.parentHash
  );
}

export function rewindCheckpoint(checkpoint: IndexerCheckpoint): IndexerCheckpoint {
  return {
    deploymentBlock: checkpoint.deploymentBlock,
    nextBlock: checkpoint.deploymentBlock,
  };
}

export function advanceCheckpoint(
  checkpoint: IndexerCheckpoint,
  lastBlock: BlockCursor,
): IndexerCheckpoint {
  return {
    deploymentBlock: checkpoint.deploymentBlock,
    nextBlock: lastBlock.blockNumber + 1n,
    lastBlockHash: lastBlock.blockHash,
  };
}
