// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IPaymentModule} from "../interfaces/IPaymentModule.sol";
import {JobTypes} from "../libraries/JobTypes.sol";

contract FixedPayment is IPaymentModule {
    bytes32 public constant MODULE_TYPE = keccak256("PHAROS_PAYMENT_FIXED");
    uint32 public constant MODULE_VERSION = 1;

    function moduleType() external pure returns (bytes32) {
        return MODULE_TYPE;
    }

    function moduleVersion() external pure returns (uint32) {
        return MODULE_VERSION;
    }

    function quoteSettlement(bytes32, JobTypes.Job calldata job)
        external
        pure
        returns (JobTypes.Settlement memory)
    {
        return JobTypes.Settlement({
            workerRecipient: job.worker,
            workerPayment: job.terms.paymentAmount,
            clientRecipient: job.client,
            clientRefund: job.terms.clientBond,
            workerBondRecipient: job.worker,
            workerBondRefund: job.terms.workerBond,
            treasury: address(0),
            treasuryFee: 0
        });
    }
}
