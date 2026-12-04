// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IPriceOracle} from "./interfaces/IPriceOracle.sol";

/// @title OraclePriceFeed
/// @notice Multi-asset Mark + TWAP price feed denominated in Paxos USDG (8 decimals).
///         Enforces explicit update timestamps so MandateRailVault rejects stale feeds
///         and Stylus Risk-Kernel rejects flash-loan Mark-vs-TWAP divergence.
contract OraclePriceFeed is IPriceOracle {
    struct FeedData {
        uint256 markPriceE8;
        uint256 twapPriceE8;
        uint64 updatedAt;
    }

    error UnauthorizedOracleAdmin(address caller);
    error InvalidPrice();

    address public admin;
    mapping(address => FeedData) private _feeds;

    event PriceUpdated(address indexed asset, uint256 markPriceE8, uint256 twapPriceE8, uint64 updatedAt);

    constructor(address admin_) {
        admin = admin_ == address(0) ? msg.sender : admin_;
    }

    function setPrice(address asset, uint256 markPriceE8, uint256 twapPriceE8) external {
        if (msg.sender != admin) revert UnauthorizedOracleAdmin(msg.sender);
        if (markPriceE8 == 0 || twapPriceE8 == 0) revert InvalidPrice();
        uint64 ts = uint64(block.timestamp);
        _feeds[asset] = FeedData(markPriceE8, twapPriceE8, ts);
        emit PriceUpdated(asset, markPriceE8, twapPriceE8, ts);
    }

    function setPriceWithTimestamp(
        address asset,
        uint256 markPriceE8,
        uint256 twapPriceE8,
        uint64 updatedAt
    ) external {
        if (msg.sender != admin) revert UnauthorizedOracleAdmin(msg.sender);
        _feeds[asset] = FeedData(markPriceE8, twapPriceE8, updatedAt);
        emit PriceUpdated(asset, markPriceE8, twapPriceE8, updatedAt);
    }

    function getPrice(address asset)
        external
        view
        override
        returns (uint256 markPriceE8, uint256 twapPriceE8, uint64 updatedAt)
    {
        FeedData memory f = _feeds[asset];
        return (f.markPriceE8, f.twapPriceE8, f.updatedAt);
    }
}
