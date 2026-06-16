// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {JobTypes} from "../libraries/JobTypes.sol";

interface IReceiptRegistry {
    function getReceipt(bytes32 jobId) external view returns (JobTypes.SettlementReceipt memory);
    function receiptHash(bytes32 jobId) external view returns (bytes32);
}
