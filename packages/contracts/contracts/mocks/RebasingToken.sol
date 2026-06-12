// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract RebasingToken is ERC20 {
    address public senderPaysExtraRecipient;

    constructor() ERC20("Rebasing Token", "REBASE") {}

    function mint(address account, uint256 amount) external {
        _mint(account, amount);
    }

    function negativeRebase(address account, uint256 amount) external {
        _burn(account, amount);
    }

    function setSenderPaysExtraRecipient(address recipient) external {
        senderPaysExtraRecipient = recipient;
    }

    function _update(address from, address to, uint256 value) internal override {
        super._update(from, to, value);
        if (
            from != address(0) && senderPaysExtraRecipient != address(0)
                && to == senderPaysExtraRecipient
        ) {
            super._update(from, address(this), 1);
        }
    }
}
