// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

library JobTypes {
    struct ArtifactRef {
        string blobId;
        bytes32 contentHash;
        string schema;
        bytes32 accessPolicyHash;
    }

    struct CanonicalJobTerms {
        string schema;
        string jobType;
        string verificationMethod;
        address paymentToken;
        uint256 paymentAmount;
        uint256 clientBond;
        uint256 workerBond;
        uint64 workDeadline;
        uint64 challengeDeadlineSeconds;
        ArtifactRef spec;
    }

    enum JobState {
        Draft,
        Open,
        Assigned,
        Funded,
        InProgress,
        Submitted,
        Verifying,
        Disputed,
        Settled,
        Refunded,
        Cancelled
    }

    struct JobTerms {
        bytes32 termsHash;
        bytes32 jobTypeHash;
        bytes32 verificationMethodHash;
        address paymentToken;
        uint256 paymentAmount;
        uint256 clientBond;
        uint256 workerBond;
        uint64 workDeadline;
        uint64 challengeDeadlineSeconds;
        bytes32 specHash;
    }

    struct ModuleSet {
        address assignment;
        address payment;
        address verifier;
        address dispute;
        address bond;
        address fee;
    }

    struct Job {
        address client;
        address worker;
        JobState state;
        JobTerms terms;
        ModuleSet modules;
        bool modulesFrozen;
    }

    struct Settlement {
        address workerRecipient;
        uint256 workerPayment;
        address clientRecipient;
        uint256 clientRefund;
        address workerBondRecipient;
        uint256 workerBondRefund;
        address treasury;
        uint256 treasuryFee;
    }

    struct LockedBalance {
        address token;
        uint256 paymentAmount;
        uint256 clientBond;
        uint256 workerBond;
    }

    struct SettlementReceipt {
        bytes32 jobId;
        JobState terminalState;
        uint256 paymentAmount;
        uint256 treasuryFee;
        uint256 clientBond;
        uint256 workerBond;
        bytes32 resultHash;
        bytes32 evidenceHash;
        uint64 timestamp;
    }

    struct DisputeRuling {
        address paymentRecipient;
        uint16 clientAwardBps;
        uint16 workerAwardBps;
        bytes32 rulingHash;
    }
}
