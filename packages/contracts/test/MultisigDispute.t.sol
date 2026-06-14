// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {JobTypes} from "../contracts/libraries/JobTypes.sol";

contract MultisigDisputeTest is Test {
    function test_RulingCarriesPaymentAndBondBps() public pure {
        JobTypes.DisputeRuling memory ruling = JobTypes.DisputeRuling({
            clientAwardBps: 6_000,
            workerAwardBps: 4_000,
            clientBondSlashBps: 1_000,
            workerBondSlashBps: 2_000,
            rulingHash: keccak256("ruling")
        });

        assertEq(uint256(ruling.clientAwardBps) + uint256(ruling.workerAwardBps), 10_000);
    }
}
