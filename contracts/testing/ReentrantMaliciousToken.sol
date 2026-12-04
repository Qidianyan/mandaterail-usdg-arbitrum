// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title ReentrantMaliciousToken
/// @notice Adversarial ERC-20 token used exclusively in `test/adversarial.attacks.test.mjs`
///         to verify MandateRailVault's `nonReentrant` lock rejects callback reentrancy during settlement.
contract ReentrantMaliciousToken {
    string public constant name = "Malicious Reentrant USDG";
    string public constant symbol = "mUSDG";
    uint8 public constant decimals = 6;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    address public attackTarget;
    bytes public attackCalldata;
    bool public armed;
    bool public reentrancyAttempted;
    bool public reentrancySucceeded;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function armAttack(address target, bytes calldata data) external {
        attackTarget = target;
        attackCalldata = data;
        armed = true;
        reentrancyAttempted = false;
        reentrancySucceeded = false;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        if (armed && msg.sender == attackTarget) {
            armed = false;
            reentrancyAttempted = true;
            (bool ok, ) = attackTarget.call(attackCalldata);
            reentrancySucceeded = ok;
            if (!ok) {
                // Propagate inner ReentrancyDetected error when desired, or record block
                revert("REENTRANCY_BLOCKED_BY_VAULT");
            }
        }
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}
