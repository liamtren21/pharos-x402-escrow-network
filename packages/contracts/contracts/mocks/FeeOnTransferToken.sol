// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract FeeOnTransferToken is ERC20 {
    uint256 internal constant FEE_BPS = 100;
    bool public feesEnabled = true;
    bool public senderPaysExtra;

    constructor() ERC20("Fee Token", "FEE") {}

    function mint(address account, uint256 amount) external {
        _mint(account, amount);
    }

    function setSenderPaysExtra(bool enabled) external {
        senderPaysExtra = enabled;
    }

    function setFeesEnabled(bool enabled) external {
        feesEnabled = enabled;
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from == address(0) || to == address(0) || !feesEnabled) {
            super._update(from, to, value);
            return;
        }

        uint256 fee = value * FEE_BPS / 10_000;
        if (senderPaysExtra) {
            super._update(from, to, value);
            super._update(from, address(this), fee);
            return;
        }
        super._update(from, address(this), fee);
        super._update(from, to, value - fee);
    }
}
